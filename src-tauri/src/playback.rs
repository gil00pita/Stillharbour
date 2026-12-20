use stillharbour_core::library::{Library, VideoChunk};
use tauri::http::{Method, Request, Response, header};

fn read(library: &Library, request: &Request<Vec<u8>>) -> Option<VideoChunk> {
    if !matches!(*request.method(), Method::GET | Method::HEAD)
        || request.uri().query().is_some()
        || !request.body().is_empty()
    {
        return None;
    }
    let mut parts = request.uri().path().strip_prefix('/')?.split('/');
    let (id, revision, policy) = (parts.next()?, parts.next()?, parts.next()?);
    if parts.next().is_some() {
        return None;
    }
    let mut ranges = request.headers().get_all(header::RANGE).iter();
    let range = match (ranges.next(), ranges.next()) {
        (None, _) => None,
        (Some(value), None) => Some(value.to_str().unwrap_or("")),
        _ => Some(""),
    };
    library
        .video_chunk(
            id,
            revision,
            policy,
            range,
            request.method() == Method::HEAD,
        )
        .ok()
}

pub fn respond(library: &Library, request: &Request<Vec<u8>>, allowed: bool) -> Response<Vec<u8>> {
    let chunk = if allowed {
        read(library, request)
    } else {
        None
    };
    let partial = request.method() == Method::GET && request.headers().contains_key(header::RANGE);
    response(chunk, partial)
}

fn response(chunk: Option<VideoChunk>, partial: bool) -> Response<Vec<u8>> {
    let builder = Response::builder()
        .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff")
        .header(header::CACHE_CONTROL, "no-store")
        .header(
            header::CONTENT_SECURITY_POLICY,
            "default-src 'none'; sandbox",
        );
    let Some(VideoChunk {
        mime,
        total,
        span,
        bytes,
    }) = chunk
    else {
        return builder.status(404).body(Vec::new()).unwrap();
    };
    let builder = builder.header(header::ACCEPT_RANGES, "bytes");
    let Some(span) = span else {
        return builder
            .status(416)
            .header(header::CONTENT_RANGE, format!("bytes */{total}"))
            .body(Vec::new())
            .unwrap();
    };
    let builder = builder
        .header(header::CONTENT_TYPE, mime)
        .header(header::CONTENT_LENGTH, span.end - span.start);
    let builder = if partial || span.end < total {
        builder.status(206).header(
            header::CONTENT_RANGE,
            format!("bytes {}-{}/{total}", span.start, span.end - 1),
        )
    } else {
        builder.status(200)
    };
    builder.body(bytes).unwrap()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn media_responses_use_inclusive_ranges_and_hide_failures() {
        let chunk = |span, bytes| {
            Some(VideoChunk {
                mime: "video/mp4",
                total: 100,
                span,
                bytes,
            })
        };
        let probe = response(chunk(Some(0..2), vec![1, 2]), true);
        assert_eq!(probe.status(), 206);
        assert_eq!(probe.headers()[header::CONTENT_RANGE], "bytes 0-1/100");
        assert_eq!(probe.headers()[header::CONTENT_LENGTH], "2");
        assert_eq!(probe.headers()[header::CACHE_CONTROL], "no-store");
        let head = response(chunk(Some(0..100), vec![]), false);
        assert_eq!(head.status(), 200);
        assert_eq!(head.headers()[header::CONTENT_LENGTH], "100");
        assert!(head.body().is_empty());
        let invalid = response(chunk(None, vec![]), true);
        assert_eq!(invalid.status(), 416);
        assert_eq!(invalid.headers()[header::CONTENT_RANGE], "bytes */100");
        let denied = response(None, false);
        assert_eq!(denied.status(), 404);
        assert!(denied.body().is_empty());
    }
}
