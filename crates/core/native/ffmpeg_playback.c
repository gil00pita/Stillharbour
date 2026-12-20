// Experimental short playback copies. The only destination is a fixed private
// memory buffer. No files, URLs, attachments, chapter titles or tag dictionaries.
#include <errno.h>
#include <math.h>
#include <stdio.h>
#include <string.h>
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libavfilter/avfilter.h>
#include <libavfilter/buffersrc.h>
#include <libavfilter/buffersink.h>
#include <libswscale/swscale.h>

typedef struct {
    uint8_t *data;
    int pos, length, capacity, full;
} Output;

static int write_bytes(void *opaque, const uint8_t *data, int size) {
    Output *out = opaque;
    if (size < 0 || size > out->capacity - out->pos) {
        out->full = 1;
        return AVERROR(ENOSPC);
    }
    memcpy(out->data + out->pos, data, size);
    out->pos += size;
    out->length = FFMAX(out->length, out->pos);
    return size;
}

static int64_t seek_bytes(void *opaque, int64_t offset, int whence) {
    Output *out = opaque;
    whence &= ~AVSEEK_FORCE;
    if (whence == AVSEEK_SIZE) return out->length;
    int base = whence == SEEK_SET ? 0 : whence == SEEK_CUR ? out->pos :
               whence == SEEK_END ? out->length : -1;
    if (base < 0 || offset < -base || offset > out->length - base) return AVERROR(EINVAL);
    return out->pos = base + (int)offset;
}

typedef struct {
    AVStream *src, *dst;
    AVCodecContext *dec, *enc;
    AVFilterGraph *audio;
    AVFilterContext *input, *sink;
    struct SwsContext *scale;
    int packets, frames;
    int64_t last_dts, last_pts;
} Track;

static void release(Track *track) {
    avcodec_free_context(&track->dec);
    avcodec_free_context(&track->enc);
    avfilter_graph_free(&track->audio);
    sws_freeContext(track->scale);
}

static int allowed_video(enum AVCodecID id) {
    switch (id) {
        case AV_CODEC_ID_HEVC: case AV_CODEC_ID_VP8: case AV_CODEC_ID_VP9:
        case AV_CODEC_ID_AV1: case AV_CODEC_ID_MJPEG: case AV_CODEC_ID_PRORES:
        case AV_CODEC_ID_MPEG2VIDEO: case AV_CODEC_ID_MPEG1VIDEO:
        case AV_CODEC_ID_WMV2: case AV_CODEC_ID_WMV3: case AV_CODEC_ID_VC1:
        case AV_CODEC_ID_FLV1: case AV_CODEC_ID_MPEG4: return 1;
        default: return 0;
    }
}

static int configure(Track *t, AVFormatContext *out) {
    const AVCodecParameters *p = t->src->codecpar;
    int video = p->codec_type == AVMEDIA_TYPE_VIDEO;
    t->last_dts = t->last_pts = AV_NOPTS_VALUE;
    if (p->extradata_size < 0 || p->extradata_size > 65536 ||
        t->src->time_base.num <= 0 || t->src->time_base.den <= 0 ||
        av_packet_side_data_get(p->coded_side_data, p->nb_coded_side_data,
                                AV_PKT_DATA_ENCRYPTION_INIT_INFO)) return 0;
    if (video && (p->color_trc == AVCOL_TRC_SMPTE2084 || p->color_trc == AVCOL_TRC_ARIB_STD_B67 ||
                  av_packet_side_data_get(p->coded_side_data, p->nb_coded_side_data, AV_PKT_DATA_DOVI_CONF) ||
                  p->width < 1 || p->height < 1 || p->width > 4096 || p->height > 4096 ||
                  p->width * p->height > 8388608)) return 0;
    if (!video && (p->ch_layout.nb_channels < 1 || p->ch_layout.nb_channels > 2 ||
                   p->sample_rate < 8000 || p->sample_rate > 48000)) return 0;
    t->dst = avformat_new_stream(out, NULL);
    if (!t->dst) return 0;
    if ((video && p->codec_id == AV_CODEC_ID_H264) || (!video && p->codec_id == AV_CODEC_ID_AAC)) {
        if (avcodec_parameters_copy(t->dst->codecpar, p) < 0) return 0;
        t->dst->codecpar->codec_tag = 0;
        t->dst->time_base = t->src->time_base;
        return 1;
    }
    if (video) {
        if (!allowed_video(p->codec_id) || p->width * p->height > 1920 * 1080 ||
            (p->width & 1) || (p->height & 1))
            return 0;
    } else if (p->codec_id != AV_CODEC_ID_OPUS && p->codec_id != AV_CODEC_ID_VORBIS &&
               p->codec_id != AV_CODEC_ID_MP3 && p->codec_id != AV_CODEC_ID_FLAC &&
               p->codec_id != AV_CODEC_ID_AC3 && p->codec_id != AV_CODEC_ID_EAC3) return 0;
    const AVCodec *decoder = avcodec_find_decoder(p->codec_id);
    const AVCodec *encoder = avcodec_find_encoder_by_name(video ? "libopenh264" : "aac");
    if (!decoder || !encoder) return 0;
    t->dec = avcodec_alloc_context3(decoder);
    t->enc = avcodec_alloc_context3(encoder);
    if (!t->dec || !t->enc || avcodec_parameters_to_context(t->dec, p) < 0) return 0;
    t->dec->thread_count = t->enc->thread_count = 1;
    t->dec->max_pixels = 1920 * 1080;
    t->dec->pkt_timebase = t->src->time_base;
    t->dec->err_recognition = AV_EF_EXPLODE;
    if (avcodec_open2(t->dec, decoder, NULL) < 0) return 0;
    t->enc->flags |= AV_CODEC_FLAG_GLOBAL_HEADER;
    if (video) {
        t->enc->width = p->width;
        t->enc->height = p->height;
        t->enc->pix_fmt = AV_PIX_FMT_YUV420P;
        t->enc->time_base = (AVRational){1, 90000};
        AVRational rate = t->src->avg_frame_rate;
        t->enc->framerate = rate.num > 0 && rate.den > 0 && av_q2d(rate) <= 60 ?
            rate : (AVRational){30, 1};
        t->enc->sample_aspect_ratio = p->sample_aspect_ratio;
        t->enc->bit_rate = 2500000;
        t->enc->gop_size = 30;
    } else {
        t->enc->sample_rate = p->sample_rate;
        t->enc->sample_fmt = AV_SAMPLE_FMT_FLTP;
        t->enc->time_base = (AVRational){1, p->sample_rate};
        av_channel_layout_default(&t->enc->ch_layout, p->ch_layout.nb_channels);
        t->enc->bit_rate = 128000;
    }
    if (avcodec_open2(t->enc, encoder, NULL) < 0 ||
        avcodec_parameters_from_context(t->dst->codecpar, t->enc) < 0) return 0;
    t->dst->time_base = t->enc->time_base;
    if (video) {
        t->dst->avg_frame_rate = t->enc->framerate;
        const AVPacketSideData *m = av_packet_side_data_get(p->coded_side_data,
            p->nb_coded_side_data, AV_PKT_DATA_DISPLAYMATRIX);
        if (m) {
            if (m->size != 9 * sizeof(int32_t)) return 0;
            AVCodecParameters *q = t->dst->codecpar;
            AVPacketSideData *copy = av_packet_side_data_new(&q->coded_side_data,
                &q->nb_coded_side_data, AV_PKT_DATA_DISPLAYMATRIX, m->size, 0);
            if (!copy) return 0;
            memcpy(copy->data, m->data, m->size);
        }
    }
    return 1;
}

static int deliver(Track *t, AVFormatContext *out, AVPacket *packet) {
    if (packet->pts == AV_NOPTS_VALUE || packet->size <= 0) return 0;
    if (packet->dts == AV_NOPTS_VALUE) packet->dts = packet->pts;
    av_packet_rescale_ts(packet, t->enc ? t->enc->time_base : t->src->time_base,
                         t->dst->time_base);
    if (packet->dts <= t->last_dts || packet->pts < packet->dts ||
        !isfinite(av_q2d(t->dst->time_base)) ||
        fabs(packet->pts * av_q2d(t->dst->time_base)) > 125.0 ||
        fabs(packet->dts * av_q2d(t->dst->time_base)) > 125.0 ||
        fabs(packet->duration * av_q2d(t->dst->time_base)) > 120.0) return 0;
    if (t->enc && t->enc->codec_type == AVMEDIA_TYPE_VIDEO && !packet->duration &&
        t->last_dts != AV_NOPTS_VALUE && packet->dts - t->last_dts <= t->dst->time_base.den) {
        packet->duration = packet->dts - t->last_dts;
    }
    t->last_dts = packet->dts;
    packet->stream_index = t->dst->index;
    packet->pos = -1;
    t->packets++;
    return av_interleaved_write_frame(out, packet) >= 0;
}

static int encode(Track *t, AVFormatContext *out, AVFrame *frame) {
    if (frame && (frame->pts == AV_NOPTS_VALUE || frame->pts <= t->last_pts)) return 0;
    if (frame) t->last_pts = frame->pts;
    if (avcodec_send_frame(t->enc, frame) < 0) return 0;
    AVPacket *packet = av_packet_alloc();
    if (!packet) return 0;
    int result;
    while ((result = avcodec_receive_packet(t->enc, packet)) >= 0) {
        if (!deliver(t, out, packet)) { result = AVERROR_INVALIDDATA; break; }
    }
    av_packet_free(&packet);
    return result == (frame ? AVERROR(EAGAIN) : AVERROR_EOF);
}

static int audio_filter(Track *t, AVFrame *frame) {
    t->audio = avfilter_graph_alloc();
    if (!t->audio) return 0;
    t->audio->nb_threads = 1;
    char args[180];
    const char *format = av_get_sample_fmt_name((enum AVSampleFormat)frame->format);
    if (!format || t->enc->frame_size != 1024 || !avfilter_get_by_name("abuffer") ||
        !avfilter_get_by_name("aformat") || !avfilter_get_by_name("asetnsamples") ||
        !avfilter_get_by_name("abuffersink")) return 0;
    snprintf(args, sizeof(args), "time_base=1/%d:sample_rate=%d:sample_fmt=%s:channel_layout=%s",
             frame->sample_rate, frame->sample_rate, format,
             frame->ch_layout.nb_channels == 1 ? "mono" : "stereo");
    AVFilterContext *convert = NULL, *blocks = NULL;
    return avfilter_graph_create_filter(&t->input, avfilter_get_by_name("abuffer"), "in", args, NULL, t->audio) >= 0 &&
        avfilter_graph_create_filter(&convert, avfilter_get_by_name("aformat"), "float", "sample_fmts=fltp", NULL, t->audio) >= 0 &&
        avfilter_graph_create_filter(&blocks, avfilter_get_by_name("asetnsamples"), "blocks", "n=1024:p=1", NULL, t->audio) >= 0 &&
        avfilter_graph_create_filter(&t->sink, avfilter_get_by_name("abuffersink"), "out", NULL, NULL, t->audio) >= 0 &&
        avfilter_link(t->input, 0, convert, 0) >= 0 && avfilter_link(convert, 0, blocks, 0) >= 0 &&
        avfilter_link(blocks, 0, t->sink, 0) >= 0 && avfilter_graph_config(t->audio, NULL) >= 0;
}

static int audio(Track *t, AVFormatContext *out, AVFrame *frame) {
    if (frame && (frame->sample_rate != t->enc->sample_rate ||
        frame->ch_layout.nb_channels != t->enc->ch_layout.nb_channels ||
        frame->nb_samples < 1 || frame->nb_samples > 65536)) return 0;
    if (!t->audio && (!frame || !audio_filter(t, frame))) return 0;
    if (av_buffersrc_add_frame_flags(t->input, frame, AV_BUFFERSRC_FLAG_KEEP_REF) < 0) return 0;
    AVFrame *block = av_frame_alloc();
    if (!block) return 0;
    int result;
    while ((result = av_buffersink_get_frame(t->sink, block)) >= 0) {
        if (!encode(t, out, block)) { result = AVERROR_INVALIDDATA; break; }
        av_frame_unref(block);
    }
    av_frame_free(&block);
    return result == (frame ? AVERROR(EAGAIN) : AVERROR_EOF);
}

static int video(Track *t, AVFormatContext *out, AVFrame *frame) {
    if (frame->width != t->enc->width || frame->height != t->enc->height ||
        frame->color_trc == AVCOL_TRC_SMPTE2084 || frame->color_trc == AVCOL_TRC_ARIB_STD_B67 ||
        av_frame_get_side_data(frame, AV_FRAME_DATA_DOVI_RPU_BUFFER) ||
        av_frame_get_side_data(frame, AV_FRAME_DATA_DOVI_METADATA) ||
        av_frame_get_side_data(frame, AV_FRAME_DATA_DYNAMIC_HDR_PLUS) ||
        av_frame_get_side_data(frame, AV_FRAME_DATA_DYNAMIC_HDR_VIVID)) return 0;
    if (frame->format == AV_PIX_FMT_YUV420P) return encode(t, out, frame);
    if (frame->format != AV_PIX_FMT_YUVJ420P && frame->format != AV_PIX_FMT_YUVJ422P &&
        frame->format != AV_PIX_FMT_YUVJ444P && frame->format != AV_PIX_FMT_YUV422P &&
        !((frame->format == AV_PIX_FMT_YUV420P10LE || frame->format == AV_PIX_FMT_YUV422P10LE) &&
          frame->color_trc == AVCOL_TRC_BT709 && frame->colorspace == AVCOL_SPC_BT709 &&
          frame->color_primaries == AVCOL_PRI_BT709)) return 0;
    t->scale = sws_getCachedContext(t->scale, frame->width, frame->height,
        (enum AVPixelFormat)frame->format, frame->width, frame->height, AV_PIX_FMT_YUV420P,
        SWS_BILINEAR, NULL, NULL, NULL);
    if (!t->scale) return 0;
    AVFrame *yuv = av_frame_alloc();
    if (!yuv) return 0;
    yuv->format = AV_PIX_FMT_YUV420P;
    yuv->width = frame->width;
    yuv->height = frame->height;
    yuv->pts = frame->pts;
    int ok = av_frame_get_buffer(yuv, 32) >= 0 &&
        sws_scale_frame(t->scale, yuv, frame) >= 0 && encode(t, out, yuv);
    av_frame_free(&yuv);
    return ok;
}

static int process(Track *t, AVFormatContext *out, AVPacket *packet) {
    if (!t->enc) return packet ? deliver(t, out, packet) : 1;
    if (avcodec_send_packet(t->dec, packet) < 0) return 0;
    AVFrame *frame = av_frame_alloc();
    if (!frame) return 0;
    int result;
    int sound = t->enc->codec_type == AVMEDIA_TYPE_AUDIO;
    while ((result = avcodec_receive_frame(t->dec, frame)) >= 0) {
        if (frame->decode_error_flags || frame->flags & AV_FRAME_FLAG_CORRUPT ||
            frame->best_effort_timestamp == AV_NOPTS_VALUE ||
            ++t->frames > (sound ? 12000 : 3600)) { result = AVERROR_INVALIDDATA; break; }
        frame->pts = av_rescale_q(frame->best_effort_timestamp, t->src->time_base, t->enc->time_base);
        int ok = sound ? audio(t, out, frame) : video(t, out, frame);
        av_frame_unref(frame);
        if (!ok) { result = AVERROR_INVALIDDATA; break; }
    }
    av_frame_free(&frame);
    if (packet) return result == AVERROR(EAGAIN);
    return result == AVERROR_EOF && (!sound || audio(t, out, NULL)) && encode(t, out, NULL);
}

int stillharbour_make_copy(AVFormatContext *in, uint8_t *buffer, int capacity) {
    Track picture = {0}, sound = {0};
    Output output = {buffer, 0, 0, capacity, 0};
    AVFormatContext *out = NULL;
    AVPacket *packet = NULL;
    AVIOContext *io = NULL;
    int result = -1;
    if (in->duration > 120 * AV_TIME_BASE) return -3;
    for (unsigned i = 0; i < in->nb_streams; ++i) {
        AVStream *s = in->streams[i];
        if (s->disposition & AV_DISPOSITION_ATTACHED_PIC) continue;
        if (s->duration > 0 && s->duration * av_q2d(s->time_base) > 120.0) return -3;
        if (s->codecpar->codec_type == AVMEDIA_TYPE_VIDEO) {
            if (picture.src) return -1;
            picture.src = s;
        } else if (s->codecpar->codec_type == AVMEDIA_TYPE_AUDIO) {
            if (sound.src) return -1;
            sound.src = s;
        }
    }
    if (!picture.src ||
        avformat_alloc_output_context2(&out, NULL, "mp4", NULL) < 0) goto done;
    uint8_t *buf = av_malloc(32768);
    if (!buf) goto done;
    io = avio_alloc_context(buf, 32768, 1, &output, NULL, write_bytes, seek_bytes);
    if (!io) { av_free(buf); goto done; }
    out->pb = io;
    out->flags |= AVFMT_FLAG_CUSTOM_IO | AVFMT_FLAG_BITEXACT;
    out->avoid_negative_ts = AVFMT_AVOID_NEG_TS_MAKE_NON_NEGATIVE;
    packet = av_packet_alloc();
    if (!packet || !configure(&picture, out) || (sound.src && !configure(&sound, out)) ||
        avformat_write_header(out, NULL) < 0) goto done;
    for (int i = 0; ; ++i) {
        if (i >= 20000 || output.full) { result = -3; goto done; }
        int read = av_read_frame(in, packet);
        if (read == AVERROR_EOF) break;
        if (read < 0 || packet->flags & AV_PKT_FLAG_CORRUPT || packet->size > 16 * 1024 * 1024 ||
            av_packet_get_side_data(packet, AV_PKT_DATA_ENCRYPTION_INFO, NULL)) goto done;
        Track *t = packet->stream_index == picture.src->index ? &picture :
            (sound.src && packet->stream_index == sound.src->index ? &sound : NULL);
        if (t && !process(t, out, packet)) goto done;
        av_packet_unref(packet);
    }
    if (in->pb->error < 0 || !process(&picture, out, NULL) || !picture.packets ||
        (sound.src && (!process(&sound, out, NULL) || !sound.packets)) ||
        av_write_trailer(out) < 0) goto done;
    avio_flush(io);
    if (!io->error) result = output.length;
done:
    release(&picture);
    release(&sound);
    av_packet_free(&packet);
    avformat_free_context(out);
    if (io) av_freep(&io->buffer);
    avio_context_free(&io);
    return output.full ? -3 : result;
}
