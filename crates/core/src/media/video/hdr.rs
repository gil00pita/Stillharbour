//! Admit only static, limited-range HEVC Main 10 HDR with consistent
//! colour information. A 10-bit sample alone does not identify HDR.
use super::{ChromaLocation, HdrSignal, HdrTransfer};
use oxideav_bitstream::hevc::{parse_sps_nal, sei::parse_sei_nal};

pub(super) struct Config {
    pub signal: HdrSignal,
    prefix: usize,
    sps: Vec<u8>,
}

fn take<'a>(bytes: &mut &'a [u8], len: usize) -> Option<&'a [u8]> {
    let (head, rest) = bytes.split_at_checked(len)?;
    *bytes = rest;
    Some(head)
}

fn uint16(bytes: &mut &[u8]) -> Option<usize> {
    Some(usize::from(u16::from_be_bytes(
        take(bytes, 2)?.try_into().ok()?,
    )))
}

fn nal_type(nal: &[u8]) -> Option<u8> {
    let header = u16::from_be_bytes(nal.get(..2)?.try_into().ok()?);
    // Single-layer stream, valid temporal ID, forbidden bit clear.
    (header & 0x81f8 == 0 && header & 7 != 0).then_some(((header >> 9) & 63) as u8)
}

fn static_sei(nal: &[u8]) -> Option<()> {
    // Do not reinterpret dynamic HDR, registered user data or an alternative
    // transfer function as an ordinary static HDR picture.
    if nal.len() > 65536
        || parse_sei_nal(nal)
            .ok()?
            .iter()
            .any(|m| matches!(m.payload_type, 4 | 147))
    {
        return None;
    }
    Some(())
}

impl Config {
    pub(super) fn parse(data: &[u8], colr: Option<&[u8]>, width: u32, height: u32) -> Option<Self> {
        if data.get(16)? & 3 != 1 || data.get(17)? & 7 != 2 || data.get(18)? & 7 != 2 {
            return None;
        }
        let prefix = usize::from(data.get(21)? & 3) + 1;
        if prefix == 3 {
            return None;
        }
        let mut arrays = data.get(23..)?;
        let mut selected = None;
        for _ in 0..*data.get(22)? {
            let kind = take(&mut arrays, 1)?[0] & 63;
            for _ in 0..uint16(&mut arrays)? {
                let len = uint16(&mut arrays)?;
                let nal = take(&mut arrays, len)?;
                if nal_type(nal)? != kind {
                    return None;
                }
                match kind {
                    32 | 34 => (),
                    33 if selected.is_none() => selected = Some(nal),
                    39 | 40 => static_sei(nal)?,
                    _ => return None,
                }
            }
        }
        if !arrays.is_empty() {
            return None;
        }
        let nal = selected?;
        let sps = parse_sps_nal(nal).ok()?;
        let w = sps.pic_width_in_luma_samples;
        let h = sps.pic_height_in_luma_samples;
        if sps.chroma_format_idc != 1
            || sps.bit_depth_luma_minus8 != 2
            || sps.bit_depth_chroma_minus8 != 2
            || w > 8192
            || h > 8192
            || w * h > 16_777_216
        {
            return None;
        }
        // Progressive HEVC defaults to left chroma. UHD HDR sources can
        // instead signal top-left co-siting for both fields.
        let chroma = match &sps.vui {
            Some(v) if v.field_seq_flag => return None,
            Some(v) if v.chroma_loc_info_present_flag => match (
                v.chroma_sample_loc_type_top_field,
                v.chroma_sample_loc_type_bottom_field,
            ) {
                (0, 0) => ChromaLocation::Left,
                (2, 2) => ChromaLocation::TopLeft,
                _ => return None,
            },
            _ => ChromaLocation::Left,
        };
        let crop = sps.conformance_window.unwrap_or_default();
        if w.checked_sub(crop.left.checked_add(crop.right)?.checked_mul(2)?)? != width
            || h.checked_sub(crop.top.checked_add(crop.bottom)?.checked_mul(2)?)? != height
        {
            return None;
        }
        // A MOV nclc atom may specify the matrix and leave the other two
        // values unspecified (2). Only fill gaps from explicit stream tags.
        let mut colour = [2u16; 3];
        let mut limited = false;
        if let Some(tag) = colr {
            match tag.get(..4)? {
                b"nclc" if tag.len() == 10 => (),
                b"nclx" if tag.len() == 11 && tag[10] & 0x80 == 0 => limited = true,
                _ => return None,
            }
            for (slot, pair) in colour.iter_mut().zip(tag[4..10].as_chunks::<2>().0) {
                *slot = u16::from_be_bytes(*pair);
            }
        }
        if let Some(vui) = sps.vui.filter(|v| v.video_signal_type_present_flag) {
            if vui.video_full_range_flag {
                return None;
            }
            limited = true;
            if vui.colour_description_present_flag {
                let signal = [
                    vui.colour_primaries,
                    vui.transfer_characteristics,
                    vui.matrix_coeffs,
                ];
                for (slot, value) in colour.iter_mut().zip(signal.map(u16::from)) {
                    if *slot == 2 {
                        *slot = value;
                    } else if value != 2 && *slot != value {
                        return None;
                    }
                }
            }
        }
        let transfer = match colour {
            [9, 16, 9] if limited => HdrTransfer::Pq,
            [9, 18, 9] if limited => HdrTransfer::Hlg,
            _ => return None,
        };
        Some(Self {
            signal: HdrSignal { transfer, chroma },
            prefix,
            sps: nal.to_vec(),
        })
    }

    pub(super) fn check_picture(&self, mut bytes: &[u8]) -> Option<()> {
        let mut picture = false;
        let mut metadata = 0;
        for _ in 0..256 {
            if bytes.is_empty() {
                break;
            }
            let len = take(&mut bytes, self.prefix)?
                .iter()
                .fold(0usize, |size, &byte| size * 256 + usize::from(byte));
            let nal = take(&mut bytes, len)?;
            match nal_type(nal)? {
                16..=21 => picture = true, // BLA, IDR or CRA
                32 | 34..=38 => (),
                33 if nal == self.sps => (),
                39 | 40 => {
                    metadata += len;
                    if metadata > 65536 {
                        return None;
                    }
                    static_sei(nal)?;
                }
                _ => return None,
            }
        }
        (picture && bytes.is_empty()).then_some(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::media::video::{Source, decode_poster, sample};
    use std::io::Cursor;

    const PQ: &[u8] = include_bytes!("../../../tests/fixtures/generated-main10-smpte2084.mov");
    const HLG: &[u8] = include_bytes!("../../../tests/fixtures/generated-main10-arib-std-b67.mov");
    const SDR: &[u8] = include_bytes!("../../../tests/fixtures/generated-main10-bt709.mov");

    fn config(input: &[u8]) -> Option<Config> {
        Source::new(Cursor::new(input))
            .ok()?
            .track(true)
            .ok()?
            .sample_entry?
            .hdr
    }

    #[test]
    fn stream_tags_identify_hdr_even_when_mov_colour_is_unspecified() {
        for (input, transfer, label) in
            [(PQ, HdrTransfer::Pq, "PQ"), (HLG, HdrTransfer::Hlg, "HLG")]
        {
            assert_eq!(config(input).unwrap().signal.transfer, transfer);
            let mut source = Source::new(Cursor::new(input)).unwrap();
            let track = source.track(true).unwrap();
            let report = decode_poster(
                source,
                track,
                32,
                Some(|movie, w, h, signal| {
                    assert_eq!((w, h), (32, 24));
                    assert_eq!(signal, Some(config(&movie).unwrap().signal));
                    Some(image::RgbaImage::new(w, h))
                }),
            )
            .unwrap();
            assert!(report.color_policy.contains(label));
            assert!(report.color_policy.contains("sRGB"));
        }
    }

    #[test]
    fn unsupported_or_ambiguous_colour_never_reaches_decoder() {
        let mut conflict = PQ.to_vec();
        let pos = conflict.windows(4).position(|v| v == b"colr").unwrap();
        conflict[pos + 10..pos + 12].copy_from_slice(&18u16.to_be_bytes());
        let mut dolby = PQ.to_vec();
        dolby[pos..pos + 4].copy_from_slice(b"dvcC");
        for input in [SDR, &conflict, &dolby] {
            let mut source = Source::new(Cursor::new(input)).unwrap();
            let track = source.track(true).unwrap();
            assert!(
                decode_poster(
                    source,
                    track,
                    256,
                    Some(|_, _, _, _| panic!("unverified HDR"))
                )
                .is_err()
            );
        }
        let start = PQ.windows(4).position(|v| v == b"hvcC").unwrap();
        let size = u32::from_be_bytes(PQ[start - 4..start].try_into().unwrap()) as usize;
        let data = &PQ[start + 4..start - 4 + size];
        let tag = b"nclx\0\x09\0\x10\0\x09\0";
        assert!(Config::parse(data, Some(tag), 128, 96).is_some());
        assert!(Config::parse(data, Some(b"nclx\0\x09\0\x10\0\x09\x80"), 128, 96).is_none());
        assert!(Config::parse(data, None, 127, 96).is_none());
        assert!(Config::parse(&data[..data.len() - 1], None, 128, 96).is_none());
    }

    #[test]
    fn reject_dynamic_metadata_changed_sps_and_truncated_picture() {
        let track = Source::new(Cursor::new(PQ)).unwrap().track(true).unwrap();
        let range = track.frame.unwrap();
        let frame = &PQ[range.start as usize..range.end as usize];
        let entry = track.sample_entry.unwrap();
        let hdr = entry.hdr.unwrap();
        assert_eq!(hdr.prefix, 4);
        assert!(hdr.check_picture(frame).is_some());
        assert!(hdr.check_picture(&frame[..frame.len() - 1]).is_none());
        for nal in [
            &[0x4e, 1, 4, 1, 0xb5, 0x80][..],
            &[0x42, 1, 1],
            &[0x7c, 1, 1],
        ] {
            let mut bytes = (nal.len() as u32).to_be_bytes().to_vec();
            bytes.extend(nal);
            bytes.extend(frame);
            assert!(hdr.check_picture(&bytes).is_none());
            let movie = sample::movie(&entry.bytes, &bytes, 128, 96);
            let mut source = Source::new(Cursor::new(&movie)).unwrap();
            let track = source.track(true).unwrap();
            assert!(
                decode_poster(
                    source,
                    track,
                    256,
                    Some(|_, _, _, _| panic!("invalid picture"))
                )
                .is_err()
            );
        }
    }
}
