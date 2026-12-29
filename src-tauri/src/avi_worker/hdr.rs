//! Limited-range BT.2020 YUV420P10LE to an opaque sRGB gallery poster.
use super::{Layout, Picture, Ptr};
use stillharbour_core::media::{ChromaLocation, HdrSignal, HdrTransfer};

pub(super) type Setup =
    unsafe extern "C" fn(*mut Ptr, *mut u8, *mut u32, *mut u32, *mut u32, *mut u32) -> u32;

// Use the decoder's native 10-bit planes. Let LibVLC scale them before
// handoff, so even a large source requires at most a 2048-pixel surface.
pub(super) unsafe extern "C" fn setup(
    opaque: *mut Ptr,
    chroma: *mut u8,
    width: *mut u32,
    height: *mut u32,
    pitches: *mut u32,
    lines: *mut u32,
) -> u32 {
    // SAFETY: LibVLC 3 supplies the four-byte chroma, output geometry and
    // arrays for all planes. The immutable layout lives until worker exit.
    unsafe {
        if std::slice::from_raw_parts(chroma, 4) != b"I0AL" {
            return 0;
        }
        let layout = &*(*opaque).cast::<Layout>();
        *width = layout.width;
        *height = layout.height;
        for plane in 0..3 {
            *pitches.add(plane) = layout.pitch;
            *lines.add(plane) = layout.lines;
        }
    }
    1
}

// Linear light relative to a 100 nit SDR white. The 1,000 nit HLG
// reference display uses the same system gamma as the fixture pipeline.
fn linear(v: f32, transfer: HdrTransfer) -> f32 {
    match transfer {
        HdrTransfer::Pq => {
            let p = v.powf(32.0 / 2523.0);
            let base = (p - 3424.0 / 4096.0).max(0.0) / (2413.0 / 128.0 - 2392.0 / 128.0 * p);
            100.0 * base.powf(16384.0 / 2610.0)
        }
        HdrTransfer::Hlg => {
            let scene = if v <= 0.5 {
                v * v / 3.0
            } else {
                (((v - 0.559_910_7) / 0.178_832_77).exp() + 0.284_668_92) / 12.0
            };
            10.0 * scene.powf(1.2)
        }
    }
}

fn hable(x: f32) -> f32 {
    (x * (0.15 * x + 0.05) + 0.004) / (x * (0.15 * x + 0.5) + 0.06) - 0.02 / 0.3
}

fn srgb(x: f32) -> u8 {
    let encoded = if x <= 0.003_130_8 {
        12.92 * x
    } else {
        1.055 * x.powf(1.0 / 2.4) - 0.055
    };
    (encoded * 255.0).round() as u8
}

struct Plane<'a> {
    samples: &'a [u16],
    pitch: usize,
    width: usize,
    height: usize,
}
impl Plane<'_> {
    fn at(&self, x: usize, y: usize) -> f32 {
        f32::from(self.samples[y * self.pitch + x])
    }

    fn chroma(&self, x: usize, y: usize, location: ChromaLocation) -> f32 {
        let col = x / 2;
        let row = y / 2;
        let next = (row + 1).min(self.height - 1);
        let (adjacent, weight) = match (location, y.is_multiple_of(2)) {
            (ChromaLocation::Left, true) => (row.saturating_sub(1), 0.25),
            (ChromaLocation::Left, false) => (next, 0.25),
            (ChromaLocation::TopLeft, true) => (row, 0.0),
            (ChromaLocation::TopLeft, false) => (next, 0.5),
        };
        let horizontal = |r| {
            let first = self.at(col, r);
            if x.is_multiple_of(2) {
                first
            } else {
                (first + self.at((col + 1).min(self.width - 1), r)) * 0.5
            }
        };
        (horizontal(row) * (1.0 - weight) + horizontal(adjacent) * weight - 512.0) / 896.0
    }
}

pub(super) fn render(picture: &Picture, signal: HdrSignal) -> Option<image::RgbaImage> {
    let layout = picture.layout;
    let pitch = layout.pitch as usize / 2;
    let plane_len = pitch * layout.lines as usize;
    if picture.pixels.len() * 16 != 3 * plane_len {
        return None;
    }
    // SAFETY: The three planes use 32-byte aligned, initialized blocks.
    // I0AL stores each 10-bit value in the low bits of a little-endian u16.
    let samples =
        unsafe { std::slice::from_raw_parts(picture.pixels.as_ptr().cast::<u16>(), 3 * plane_len) };
    let plane = |i: usize| Plane {
        samples: &samples[i * plane_len..(i + 1) * plane_len],
        pitch,
        width: layout.width.div_ceil(2) as usize,
        height: layout.height.div_ceil(2) as usize,
    };
    let (luma, cb, cr) = (plane(0), plane(1), plane(2));
    // Evaluate the transfer functions once per code instead of multiple
    // powers per pixel. Keep extra precision for interpolated chroma.
    let table: Vec<_> = (0..=4096)
        .map(|i| linear(i as f32 / 4096.0, signal.transfer))
        .collect();
    let lookup = |v: f32| table[(v.clamp(0.0, 1.0) * 4096.0).round() as usize];
    let white = hable(10.0);
    Some(image::RgbaImage::from_fn(
        layout.width,
        layout.height,
        |x, y| {
            let (x, y) = (x as usize, y as usize);
            let y_code = (luma.at(x, y) - 64.0) / 876.0;
            let u = cb.chroma(x, y, signal.chroma);
            let v = cr.chroma(x, y, signal.chroma);
            let r = lookup(y_code + 1.4746 * v);
            let g = lookup(y_code - 0.164_553 * u - 0.571_353 * v);
            let b = lookup(y_code + 1.8814 * u);
            // Convert linear BT.2020 primaries to BT.709. Apply the same
            // tone-map gain to all channels so highlight hues stay together.
            let red = 1.660_491 * r - 0.587_641 * g - 0.072_850 * b;
            let green = -0.124_550 * r + 1.132_9 * g - 0.008_350 * b;
            let blue = -0.018_151 * r - 0.100_579 * g + 1.118_73 * b;
            let peak = red.max(green).max(blue).max(1e-6);
            let gain = hable(peak) / (white * peak);
            image::Rgba([srgb(red * gain), srgb(green * gain), srgb(blue * gain), 255])
        },
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn chroma_interpolation_tracks_siting_and_clamps_edges() {
        let plane = Plane {
            samples: &[512, 736, 960, 960],
            pitch: 2,
            width: 2,
            height: 2,
        };
        assert_eq!(plane.chroma(0, 0, ChromaLocation::Left), 0.0);
        assert_eq!(plane.chroma(1, 0, ChromaLocation::Left), 0.125);
        assert_eq!(plane.chroma(0, 1, ChromaLocation::Left), 0.125);
        assert_eq!(plane.chroma(0, 1, ChromaLocation::TopLeft), 0.25);
        assert_eq!(plane.chroma(0, 2, ChromaLocation::TopLeft), 0.5);
        assert_eq!(plane.chroma(3, 3, ChromaLocation::Left), 0.5);
    }

    #[test]
    fn reference_black_and_peak_white_are_finite() {
        for (signal, white) in [(HdrTransfer::Pq, 100.0), (HdrTransfer::Hlg, 10.0)] {
            assert_eq!(linear(0.0, signal), 0.0);
            assert!((linear(1.0, signal) - white).abs() < 0.001);
        }
    }
}
