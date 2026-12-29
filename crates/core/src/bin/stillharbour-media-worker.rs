fn main() {
    let args: Vec<_> = std::env::args_os().collect();
    #[cfg(feature = "ffmpeg-probe")]
    if args.len() == 2 && args[1] == "--fixture-ffmpeg-playback" {
        if let Err(error) = stillharbour_core::media::playback_worker() {
            std::process::exit(match error.code {
                stillharbour_core::domain::ErrorCode::Unsupported => 2,
                _ => 1,
            });
        }
        return;
    }
    #[cfg(feature = "ffmpeg-probe")]
    if args.len() == 2
        && matches!(
            args[1].to_str(),
            Some("--fixture-ffmpeg-metadata" | "--fixture-ffmpeg-poster")
        )
    {
        if stillharbour_core::media::run_probe(args[1] == "--fixture-ffmpeg-poster").is_err() {
            std::process::exit(1);
        }
        return;
    }
    if args
        .get(1)
        .is_some_and(|arg| arg == "--video-metadata-file-v1")
    {
        if args.len() != 2 || stillharbour_core::media::video_metadata_worker().is_err() {
            std::process::exit(1);
        }
        return;
    }
    if args
        .get(1)
        .is_some_and(|arg| arg == "--metadata-worker-stdin-v1")
    {
        if args.len() != 2 || stillharbour_core::media::metadata_worker().is_err() {
            std::process::exit(1);
        }
        return;
    }
    if args.get(1).is_some_and(|arg| arg == "--inspection-worker") {
        let result = if args.len() == 5 {
            stillharbour_core::inspection::decoder::worker(&args[2], &args[3], &args[4])
        } else {
            Err(stillharbour_core::domain::AppError::new(
                stillharbour_core::domain::ErrorCode::InvalidInput,
                "Invalid inspection worker arguments.",
            ))
        };
        std::process::exit(if result.is_ok() { 0 } else { 1 });
    }
    if args
        .get(1)
        .is_some_and(|arg| arg == "--media-worker-file-v2" || arg == "--media-worker-stdin-v2")
    {
        let result = if (3..=4).contains(&args.len()) {
            stillharbour_core::media::worker_v2_arguments(
                &args[2],
                args.get(3).map(|s| s.as_os_str()),
                args[1] == "--media-worker-file-v2",
                None,
            )
        } else {
            Err(stillharbour_core::domain::AppError::new(
                stillharbour_core::domain::ErrorCode::InvalidInput,
                "Invalid rendition worker arguments.",
            ))
        };
        if result.is_err() {
            std::process::exit(1);
        }
        return;
    }
    if args.get(1).is_some_and(|arg| arg == "--media-worker-file") {
        let result = if (3..=4).contains(&args.len()) {
            stillharbour_core::media::worker_file_arguments(
                &args[2],
                args.get(3).map(|s| s.as_os_str()),
            )
        } else {
            Err(stillharbour_core::domain::AppError::new(
                stillharbour_core::domain::ErrorCode::InvalidInput,
                "Invalid preview worker arguments.",
            ))
        };
        if result.is_err() {
            std::process::exit(1);
        }
        return;
    }
    if (3..=4).contains(&args.len()) && args[1] == "--media-worker-stdin" {
        let result = stillharbour_core::media::worker_stdin_arguments(
            &args[2],
            args.get(3).map(|s| s.as_os_str()),
        );
        if result.is_err() {
            eprintln!("Preview unavailable; original unchanged.");
            std::process::exit(1);
        }
        return;
    }
    if args.len() != 3 || args[1] != "--media-worker" {
        std::process::exit(2);
    }
    if stillharbour_core::media::worker_main(std::path::Path::new(&args[2])).is_err() {
        eprintln!("Media worker failed; input was preserved.");
        std::process::exit(1);
    }
}
