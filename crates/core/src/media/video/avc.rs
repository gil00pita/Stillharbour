use super::*;
use rust_h264::{
    decoder::{Decoder, Frame},
    nal::{NalUnitType, parse_avcc, parse_avcc_config},
};

pub(super) fn decode(
    config: &[u8],
    mut sample: &[u8],
    dimensions: (u32, u32),
) -> Result<image::DynamicImage> {
    let config = parse_avcc_config(config).map_err(|_| invalid())?;
    let mut decoder = Decoder::new();
    let mut idr = false;
    let mut feed = |nal: &rust_h264::nal::NalUnit<'_>| -> Result<()> {
        match nal.nal_unit_type {
            NalUnitType::Sps => {
                // Validate the coded dimensions too. Container dimensions and
                // the visible crop alone do not bound decoder allocations.
                let s = rust_h264::sps::parse_sps(&nal.rbsp).map_err(|_| invalid())?;
                let w = (u64::from(s.pic_width_in_mbs_minus1) + 1) * 16;
                let h = (u64::from(s.pic_height_in_map_units_minus1) + 1)
                    * if s.frame_mbs_only_flag { 16 } else { 32 };
                if w > 8192 || h > 8192 || w * h > 16_777_216 {
                    return Err(limit());
                }
                if (s.width(), s.height()) != dimensions || s.bit_depth_luma_minus8 != 0 {
                    return Err(codec());
                }
            }
            NalUnitType::Pps => {}
            NalUnitType::SliceIdr => idr = true,
            NalUnitType::Slice => return Err(codec()),
            _ => return Ok(()),
        }
        if decoder.decode_nal(nal).map_err(|_| codec())?.is_some() {
            return Err(invalid());
        }
        Ok(())
    };
    for nal in config.sps_nals.iter().chain(&config.pps_nals) {
        feed(nal)?;
    }
    let prefix = config.length_size;
    // Parse a single NAL at a time so hostile tiny lengths cannot amplify
    // the sample into an unbounded list. Require the complete packet.
    for _ in 0..256 {
        if sample.is_empty() {
            break;
        }
        let len = sample
            .get(..prefix)
            .ok_or_else(invalid)?
            .iter()
            .fold(0usize, |n, b| n * 256 + usize::from(*b));
        let packet = sample.get(..len + prefix).ok_or_else(invalid)?;
        let units = parse_avcc(packet, prefix);
        feed(units.first().ok_or_else(invalid)?)?;
        sample = &sample[packet.len()..];
    }
    if !sample.is_empty() {
        return Err(limit());
    }
    if !idr {
        return Err(codec());
    }
    let frame = decoder.flush().ok_or_else(codec)?;
    if (frame.width, frame.height) != dimensions || frame.bit_depth != 8 {
        return Err(codec());
    }
    rgb(&frame)
}

// Poster approximation for standard-range SDR. No HDR or playback claim.
fn rgb(frame: &Frame) -> Result<image::DynamicImage> {
    let (w, h) = (frame.width as usize, frame.height as usize);
    let (cw, ch) = (
        frame.chroma_width() as usize,
        frame.chroma_height() as usize,
    );
    if cw == 0
        || ch == 0
        || frame.y.len() != w * h
        || frame.u.len() != cw * ch
        || frame.v.len() != cw * ch
    {
        return Err(invalid());
    }
    let (rv, gu, gv, bu) = if h >= 720 || w >= 1280 {
        (459, 55, 136, 541)
    } else {
        (409, 100, 208, 516)
    };
    let mut pixels = Vec::with_capacity(w * h * 3);
    let byte = |n: i32| ((n + 128) >> 8).clamp(0, 255) as u8;
    for row in 0..h {
        for x in 0..w {
            let c = (row * ch / h) * cw + x * cw / w;
            let y = (i32::from(frame.y[row * w + x]) - 16) * 298;
            let u = i32::from(frame.u[c]) - 128;
            let v = i32::from(frame.v[c]) - 128;
            pixels.extend_from_slice(&[
                byte(y + rv * v),
                byte(y - gu * u - gv * v),
                byte(y + bu * u),
            ]);
        }
    }
    image::RgbImage::from_raw(frame.width, frame.height, pixels)
        .map(image::DynamicImage::ImageRgb8)
        .ok_or_else(invalid)
}
