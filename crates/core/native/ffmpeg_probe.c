// Fixture worker only. No path, URL, codec name or option comes from the caller.
#include <errno.h>
#include <stdint.h>
#include <string.h>
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavutil/mem.h>
#include <libswscale/swscale.h>

typedef int (*ReadAt)(void *, int64_t, uint8_t *, int);
typedef struct {
    ReadAt read_at;
    void *source;
    int64_t size, pos;
} Input;

typedef struct {
    int width, height, codec, thumb_width, thumb_height, orientation, bit_depth;
    double duration, fps;
} Info;

// The catalog route must agree with the bounded ISO reader. A standalone
// fixture command has no prior selection and passes NULL instead.
typedef struct {
    int track_id, width, height, orientation;
    int64_t offset, length;
} Expected;

static int matrix_orientation(const uint8_t *data, size_t size) {
    int32_t m[9];
    if (!data || size != sizeof(m)) return 0;
    memcpy(m, data, sizeof(m));
    // Exact unit quarter turns, allowing translation of the display origin.
    if (m[2] || m[5] || m[8] != (1 << 30)) return 0;
    if (!m[1] && !m[3] && m[0] == m[4]) {
        if (m[0] == 65536) return 1;
        if (m[0] == -65536) return 3;
    }
    if (!m[0] && !m[4]) {
        if (m[1] == 65536 && m[3] == -65536) return 6;
        if (m[1] == -65536 && m[3] == 65536) return 8;
    }
    return 0;
}

static int read_packet(void *opaque, uint8_t *buf, int count) {
    Input *in = opaque;
    if (in->pos == in->size) return AVERROR_EOF;
    if (count > in->size - in->pos) count = (int)(in->size - in->pos);
    if (count <= 0 || !in->read_at(in->source, in->pos, buf, count)) return AVERROR(EIO);
    in->pos += count;
    return count;
}

static int64_t seek_input(void *opaque, int64_t offset, int whence) {
    Input *in = opaque;
    whence &= ~AVSEEK_FORCE;
    if (whence == AVSEEK_SIZE) return in->size;
    int64_t base;
    switch (whence) {
        case SEEK_SET: base = 0; break;
        case SEEK_CUR: base = in->pos; break;
        case SEEK_END: base = in->size; break;
        default: return AVERROR(EINVAL);
    }
    if (offset < -base || offset > in->size - base) return AVERROR(EINVAL);
    return in->pos = base + offset;
}

static int deny_open(AVFormatContext *ctx, AVIOContext **pb, const char *url,
                     int flags, AVDictionary **options) {
    (void)ctx; (void)pb; (void)url; (void)flags; (void)options;
    return AVERROR(EACCES);
}

static int hdr_transfer(enum AVColorTransferCharacteristic transfer) {
    return transfer == AVCOL_TRC_SMPTE2084 || transfer == AVCOL_TRC_ARIB_STD_B67;
}

static int hdr_frame(const AVFrame *frame) {
    return hdr_transfer(frame->color_trc) ||
        av_frame_get_side_data(frame, AV_FRAME_DATA_DOVI_RPU_BUFFER) ||
        av_frame_get_side_data(frame, AV_FRAME_DATA_DOVI_METADATA) ||
        av_frame_get_side_data(frame, AV_FRAME_DATA_DYNAMIC_HDR_PLUS) ||
        av_frame_get_side_data(frame, AV_FRAME_DATA_DYNAMIC_HDR_VIVID);
}

// A 10-bit pixel layout alone establishes neither SDR nor its color space.
static int bt709_sdr(const AVFrame *frame, const AVCodecParameters *p) {
    return frame->color_trc == AVCOL_TRC_BT709 && frame->colorspace == AVCOL_SPC_BT709 &&
        frame->color_primaries == AVCOL_PRI_BT709 &&
        (p->color_trc == AVCOL_TRC_UNSPECIFIED || p->color_trc == AVCOL_TRC_BT709) &&
        (p->color_space == AVCOL_SPC_UNSPECIFIED || p->color_space == AVCOL_SPC_BT709) &&
        (p->color_primaries == AVCOL_PRI_UNSPECIFIED || p->color_primaries == AVCOL_PRI_BT709);
}

static int poster(AVFormatContext *format, AVStream *stream, Info *info,
                  const Expected *expected, int edge, uint8_t *rgba) {
    int ok = -1;
    AVCodecParameters *params = stream->codecpar;
    if (hdr_transfer(params->color_trc) || av_packet_side_data_get(params->coded_side_data,
        params->nb_coded_side_data, AV_PKT_DATA_DOVI_CONF)) return -2;
    const AVCodec *codec = avcodec_find_decoder(params->codec_id);
    if (!codec || !info->orientation || edge < 1 || edge > 2048) return -1;
    AVCodecContext *decoder = avcodec_alloc_context3(codec);
    AVFrame *frame = av_frame_alloc();
    AVPacket *packet = av_packet_alloc();
    struct SwsContext *scale = NULL;
    if (!decoder || !frame || !packet ||
        avcodec_parameters_to_context(decoder, params) < 0) goto done;
    decoder->thread_count = 1;
    decoder->max_pixels = 16777216;
    decoder->err_recognition = AV_EF_EXPLODE;
    if (avcodec_open2(decoder, codec, NULL) < 0) goto done;
    for (int i = 0; i < 64; ++i) {
        if (av_read_frame(format, packet) < 0) goto done;
        if (packet->stream_index == stream->index) break;
        av_packet_unref(packet);
    }
    if (packet->stream_index != stream->index ||
        !(packet->flags & AV_PKT_FLAG_KEY) || packet->flags & AV_PKT_FLAG_CORRUPT ||
        packet->size <= 0 || packet->size > 16 * 1024 * 1024 ||
        (expected && (packet->pos != expected->offset || packet->size != expected->length)) ||
        av_packet_get_side_data(packet, AV_PKT_DATA_DISPLAYMATRIX, NULL) ||
        av_packet_get_side_data(packet, AV_PKT_DATA_ENCRYPTION_INFO, NULL) ||
        avcodec_send_packet(decoder, packet) < 0) goto done;
    int result = avcodec_receive_frame(decoder, frame);
    if (result == AVERROR(EAGAIN) && avcodec_send_packet(decoder, NULL) >= 0)
        result = avcodec_receive_frame(decoder, frame);
    if (result < 0 || frame->decode_error_flags || frame->flags & AV_FRAME_FLAG_CORRUPT ||
        frame->width != info->width || frame->height != info->height) goto done;
    if (hdr_frame(frame)) {
        ok = -2;
        goto done;
    }
    if (frame->format == AV_PIX_FMT_YUV420P) info->bit_depth = 8;
    else if (frame->format == AV_PIX_FMT_YUV420P10LE && bt709_sdr(frame, params))
        info->bit_depth = 10;
    else goto done;
    // A decoder can propagate the stream matrix to its frames. Apply it
    // exactly once, in Rust, and refuse conflicting per-frame transforms.
    const AVFrameSideData *matrix = av_frame_get_side_data(frame, AV_FRAME_DATA_DISPLAYMATRIX);
    if (matrix && matrix_orientation(matrix->data, matrix->size) != info->orientation) goto done;
    int longest = FFMAX(edge, FFMAX(frame->width, frame->height));
    info->thumb_width = FFMAX(1, frame->width * edge / longest);
    info->thumb_height = FFMAX(1, frame->height * edge / longest);
    scale = sws_getContext(frame->width, frame->height, (enum AVPixelFormat)frame->format,
                           info->thumb_width, info->thumb_height, AV_PIX_FMT_RGBA,
                           SWS_BILINEAR, NULL, NULL, NULL);
    if (!scale) goto done;
    if (info->bit_depth == 10) {
        const int *coefficients = sws_getCoefficients(SWS_CS_ITU709);
        if (!coefficients || sws_setColorspaceDetails(scale, coefficients,
            frame->color_range == AVCOL_RANGE_JPEG, coefficients, 1, 0, 1 << 16, 1 << 16) < 0)
            goto done;
    }
    uint8_t *planes[4] = {rgba, NULL, NULL, NULL};
    int strides[4] = {edge * 4, 0, 0, 0};
    if (sws_scale(scale, (const uint8_t *const *)frame->data, frame->linesize,
                  0, frame->height, planes, strides) == info->thumb_height) ok = 1;
done:
    sws_freeContext(scale);
    av_packet_free(&packet);
    av_frame_free(&frame);
    avcodec_free_context(&decoder);
    return ok;
}

enum Container { ISO = 0, MATROSKA = 1, WEBM = 2 };

int stillharbour_probe(void *source, ReadAt read_at, int64_t size, int container,
                     const Expected *expected, Info *info, int edge, uint8_t *rgba) {
    if (container < ISO || container > WEBM || (expected && container != ISO)) return 0;
    av_log_set_level(AV_LOG_QUIET);
    av_max_alloc(64 * 1024 * 1024);
    Input input = {read_at, source, size, 0};
    const AVInputFormat *demuxer = av_find_input_format(container == ISO ? "mov" : "matroska");
    if (!demuxer) return 0;
    uint8_t *buf = av_malloc(32768);
    if (!buf) return 0;
    AVIOContext *io = avio_alloc_context(buf, 32768, 0, &input, read_packet, NULL, seek_input);
    if (!io) { av_free(buf); return 0; }
    int ok = 0;
    AVFormatContext *format = avformat_alloc_context();
    if (!format) goto done;
    format->pb = io;
    format->flags |= AVFMT_FLAG_CUSTOM_IO;
    format->io_open = deny_open;
    format->max_streams = 32;
    format->max_index_size = 4 * 1024 * 1024;
    format->protocol_whitelist = av_strdup("");
    if (!format->protocol_whitelist ||
        avformat_open_input(&format, NULL, demuxer, NULL) < 0) goto done;
    // Never run automatic codec probing or decode audio during indexing.
    for (unsigned i = 0; i < format->nb_streams; ++i) {
        AVStream *stream = format->streams[i];
        AVCodecParameters *p = stream->codecpar;
        if (p->codec_type != AVMEDIA_TYPE_VIDEO || stream->disposition & AV_DISPOSITION_ATTACHED_PIC)
            continue;
        if (expected && stream->id != expected->track_id) continue;
        if (expected && p->codec_id != AV_CODEC_ID_HEVC) {
            // Preserve the original reader's metadata for other unknown codecs.
            ok = rgba ? -1 : 1;
            break;
        }
        if (p->width < 1 || p->height < 1 || p->width > 8192 || p->height > 8192 ||
            p->width * p->height > 16777216 || p->extradata_size > 65536) goto done;
        if (container == WEBM && p->codec_id != AV_CODEC_ID_VP8 &&
            p->codec_id != AV_CODEC_ID_VP9 && p->codec_id != AV_CODEC_ID_AV1) goto done;
        switch (p->codec_id) {
            case AV_CODEC_ID_H264: info->codec = 1; break;
            case AV_CODEC_ID_HEVC: info->codec = 2; break;
            case AV_CODEC_ID_VP9: info->codec = 3; break;
            case AV_CODEC_ID_VP8:
                if (container == ISO) goto done;
                info->codec = 4;
                break;
            case AV_CODEC_ID_AV1:
                if (container == ISO) goto done;
                info->codec = 5;
                break;
            default: goto done;
        }
        info->width = p->width;
        info->height = p->height;
        const AVPacketSideData *matrix = av_packet_side_data_get(p->coded_side_data,
            p->nb_coded_side_data, AV_PKT_DATA_DISPLAYMATRIX);
        info->orientation = matrix ? matrix_orientation(matrix->data, matrix->size) : 1;
        if (expected && (info->width != expected->width || info->height != expected->height ||
            (rgba && info->orientation != expected->orientation))) goto done;
        if (stream->duration > 0) info->duration = stream->duration * av_q2d(stream->time_base);
        else if (format->duration > 0) info->duration = (double)format->duration / AV_TIME_BASE;
        if (stream->avg_frame_rate.den > 0) info->fps = av_q2d(stream->avg_frame_rate);
        ok = rgba ? poster(format, stream, info, expected, edge, rgba) : 1;
        break;
    }
done:
    avformat_close_input(&format);
    av_freep(&io->buffer);
    avio_context_free(&io);
    return ok;
}
