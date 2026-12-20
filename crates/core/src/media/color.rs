//! Derivatives only. Never assign sRGB to tagged pixels without a transform.
use super::*;
use moxcms::{ColorProfile, ProfileText};
#[cfg(not(target_os = "macos"))]
use moxcms::{DataColorSpace, Layout};

fn unsupported() -> AppError {
    AppError::new(ErrorCode::Unsupported, ICC_POLICY_UNSUPPORTED)
}

pub(super) fn embedded(decoder: &mut impl ImageDecoder) -> Result<Option<ColorProfile>> {
    let Some(profile) = decoder.icc_profile().map_err(|_| unsupported())? else {
        return Ok(None);
    };
    if !(132..=4 * 1024 * 1024).contains(&profile.len())
        || profile[..4] != (profile.len() as u32).to_be_bytes()
        || &profile[36..40] != b"acsp"
    {
        return Err(unsupported());
    }
    ColorProfile::new_from_slice(&profile)
        .map(Some)
        .map_err(|_| unsupported())
}

pub(super) fn description(profile: &ColorProfile) -> String {
    let text = match profile.description.as_ref() {
        Some(ProfileText::PlainString(s)) => Some(s),
        Some(ProfileText::Description(d)) => Some(&d.ascii_string),
        Some(ProfileText::Localizable(items)) => items
            .iter()
            .find(|s| s.language == "en")
            .or_else(|| items.first())
            .map(|s| &s.value),
        None => None,
    };
    let label: String = text
        .into_iter()
        .flat_map(|s| s.chars())
        .filter(|c| !c.is_control())
        .take(128)
        .collect();
    if label.trim().is_empty() {
        format!("{:?} ICC", profile.color_space)
    } else {
        label.trim().to_owned()
    }
}

#[cfg(not(target_os = "macos"))]
pub(super) fn srgb(image: image::DynamicImage, profile: &ColorProfile) -> Result<image::RgbaImage> {
    let width = image.width();
    let height = image.height();
    let (layout, channels, input) = match (profile.color_space, image.color().has_color()) {
        (DataColorSpace::Rgb, true) => (Layout::Rgba, 4, image.into_rgba8().into_raw()),
        (DataColorSpace::Gray, false) => {
            (Layout::GrayAlpha, 2, image.into_luma_alpha8().into_raw())
        }
        _ => return Err(unsupported()),
    };
    let transform = profile
        .create_transform_8bit(
            layout,
            &ColorProfile::new_srgb(),
            Layout::Rgba,
            Default::default(),
        )
        .map_err(|_| unsupported())?;
    let mut output = image::RgbaImage::new(width, height);
    for (src, dst) in input
        .chunks_exact(width as usize * channels)
        .zip(output.chunks_exact_mut(width as usize * 4))
    {
        transform.transform(src, dst).map_err(|_| unsupported())?;
        // Alpha is coverage, independent of the color transform.
        for (pixel, converted) in src.chunks_exact(channels).zip(dst.as_chunks_mut::<4>().0) {
            converted[3] = pixel[channels - 1];
        }
    }
    Ok(output)
}

#[cfg(all(test, not(target_os = "macos")))]
mod tests {
    use super::*;
    use image::{ExtendedColorType, ImageEncoder};
    fn png(profile: ColorProfile, data: &[u8], color: ExtendedColorType) -> Vec<u8> {
        let mut bytes = Vec::new();
        let mut encoder = image::codecs::png::PngEncoder::new(&mut bytes);
        encoder.set_icc_profile(profile.encode().unwrap()).unwrap();
        encoder.write_image(data, 1, 1, color).unwrap();
        bytes
    }
    #[test]
    fn tagged_rgb_and_gray_previews_convert_to_srgb_and_keep_alpha() {
        let input = [180, 90, 50, 77];
        for (profile, identity) in [
            (ColorProfile::new_srgb(), true),
            (ColorProfile::new_display_p3(), false),
            (ColorProfile::new_adobe_rgb(), false),
        ] {
            let data = png(profile, &input, ExtendedColorType::Rgba8);
            let report = decode_bytes(&data, 32, PreviewFormat::Auto).unwrap();
            let pixel = image::load_from_memory(&report.png)
                .unwrap()
                .into_rgba8()
                .get_pixel(0, 0)
                .0;
            assert_eq!(pixel[3], 77);
            assert_eq!(pixel[0].abs_diff(input[0]) <= 1, identity);
        }
        let data = png(
            ColorProfile::new_gray_with_gamma(2.2),
            &[125, 33],
            ExtendedColorType::La8,
        );
        let report = decode_bytes(&data, 32, PreviewFormat::Auto).unwrap();
        let pixel = image::load_from_memory(&report.png)
            .unwrap()
            .into_rgba8()
            .get_pixel(0, 0)
            .0;
        assert_eq!(pixel[3], 33);
        assert!(pixel[0].abs_diff(pixel[2]) <= 1);
    }
}
