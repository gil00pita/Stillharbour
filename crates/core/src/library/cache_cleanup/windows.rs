//! Dispose only an indexed leaf opened relative to the pinned NTFS cache.
use super::{AppError, ErrorCode, File, Result, validate};
use crate::filesystem::windows as native;
use std::{
    ffi::OsStr,
    os::windows::io::{AsRawHandle, FromRawHandle},
    ptr,
};
use windows_sys::{
    Wdk::{Foundation::OBJECT_ATTRIBUTES, Storage::FileSystem as nt},
    Win32::{
        Foundation::{INVALID_HANDLE_VALUE, RtlNtStatusToDosError, UNICODE_STRING},
        Storage::FileSystem::*,
        System::IO::IO_STATUS_BLOCK,
    },
};

fn conflict() -> AppError {
    AppError::new(
        ErrorCode::Conflict,
        "A cached preview changed or could not be removed. The library was retained. Review again.",
    )
}

pub(super) fn check_directory(parent: &File, directory: &File) -> Result<()> {
    let name = OsStr::new("thumbnails");
    let id = native::identity(directory)?;
    if !native::destination_entry(parent, name)?.is_some_and(|entry| {
        entry.name == name
            && entry.file_id == id.file
            && entry.attributes & FILE_ATTRIBUTE_REPARSE_POINT == 0
    }) {
        return Err(conflict());
    }
    Ok(())
}

pub(super) fn remove(parent: &File, directory: &File, key: &str) -> Result<()> {
    check_directory(parent, directory)?;
    // The caller accepts exactly 64 ASCII hex digits. Never open for deletion
    // by file ID: authority extends only to this particular directory entry.
    let leaf = format!("{key}.png");
    let name = OsStr::new(&leaf);
    let Some(entry) = native::destination_entry(directory, name)? else {
        return Ok(());
    };
    if entry.name != name
        || entry.attributes
            & (FILE_ATTRIBUTE_DIRECTORY
                | FILE_ATTRIBUTE_REPARSE_POINT
                | FILE_ATTRIBUTE_READONLY
                | FILE_ATTRIBUTE_OFFLINE
                | FILE_ATTRIBUTE_RECALL_ON_OPEN
                | FILE_ATTRIBUTE_RECALL_ON_DATA_ACCESS)
            != 0
    {
        return Err(conflict());
    }
    let mut wide: Vec<u16> = leaf.encode_utf16().collect();
    let string = UNICODE_STRING {
        Length: (wide.len() * 2) as u16,
        MaximumLength: (wide.len() * 2) as u16,
        Buffer: wide.as_mut_ptr(),
    };
    let attributes = OBJECT_ATTRIBUTES {
        Length: size_of::<OBJECT_ATTRIBUTES>() as u32,
        RootDirectory: directory.as_raw_handle(),
        ObjectName: &string,
        ..Default::default()
    };
    let mut handle = ptr::null_mut();
    let mut io = IO_STATUS_BLOCK::default();
    // SAFETY: All buffers and the parent handle outlive this synchronous call.
    // Only open an existing non-directory leaf, excluding other readers/writers
    // and rename/delete handles through validation and disposition.
    let status = unsafe {
        nt::NtCreateFile(
            &mut handle,
            FILE_GENERIC_READ | DELETE,
            &attributes,
            &mut io,
            ptr::null(),
            FILE_ATTRIBUTE_NORMAL,
            0,
            nt::FILE_OPEN,
            nt::FILE_SYNCHRONOUS_IO_NONALERT
                | nt::FILE_OPEN_REPARSE_POINT
                | nt::FILE_NON_DIRECTORY_FILE
                | nt::FILE_OPEN_NO_RECALL,
            ptr::null(),
            0,
        )
    };
    if status < 0 || handle.is_null() || handle == INVALID_HANDLE_VALUE {
        // SAFETY: NT status conversion has no pointer arguments.
        let error =
            std::io::Error::from_raw_os_error(unsafe { RtlNtStatusToDosError(status) } as i32);
        return Err(AppError::new(
            ErrorCode::Io,
            "A cached preview could not be opened for cleanup. Close any app using it and review again.",
        ).caused_by(error.to_string()));
    }
    // SAFETY: successful NtCreateFile transferred a single valid handle.
    let mut file = native::checked(unsafe { File::from_raw_handle(handle) })?;
    let identity = validate(&mut file)?;
    check_directory(parent, directory)?;
    if status != 0
        || identity.volume != native::identity(directory)?.volume
        || identity.file != entry.file_id
        || !native::destination_entry(directory, name)?
            .is_some_and(|current| current.name == name && current.file_id == identity.file)
    {
        return Err(conflict());
    }
    let disposition = FILE_DISPOSITION_INFO { DeleteFile: true };
    // SAFETY: valid SDK buffer and the same exclusive handle just validated.
    if unsafe {
        SetFileInformationByHandle(
            file.as_raw_handle(),
            FileDispositionInfo,
            (&raw const disposition).cast(),
            size_of::<FILE_DISPOSITION_INFO>() as u32,
        )
    } == 0
    {
        return Err(conflict().caused_by(std::io::Error::last_os_error().to_string()));
    }
    drop(file);
    if native::destination_entry(directory, name)?.is_some() {
        return Err(conflict());
    }
    Ok(())
}
