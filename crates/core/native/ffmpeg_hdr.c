// Fixed, single-frame HDR preview. No graph, path, URL or options from a file.
#include <stdio.h>
#include <libavfilter/avfilter.h>
#include <libavfilter/buffersink.h>
#include <libavfilter/buffersrc.h>

static int append(AVFilterGraph *graph, AVFilterContext **last,
                  const char *name, const char *instance, const char *args) {
    const AVFilter *filter = avfilter_get_by_name(name);
    AVFilterContext *next = NULL;
    if (!filter || avfilter_graph_create_filter(&next, filter, instance, args, NULL, graph) < 0 ||
        (*last && avfilter_link(*last, 0, next, 0) < 0)) return 0;
    *last = next;
    return 1;
}

int stillharbour_tonemap(AVFrame *frame, int w, int h, int stride, uint8_t *rgba) {
    if (w < 1 || h < 1 || w > 2048 || h > 2048 || stride < 4 * w ||
        frame->format != AV_PIX_FMT_YUV420P10LE ||
        frame->colorspace != AVCOL_SPC_BT2020_NCL ||
        frame->color_primaries != AVCOL_PRI_BT2020 ||
        (frame->color_trc != AVCOL_TRC_SMPTE2084 && frame->color_trc != AVCOL_TRC_ARIB_STD_B67) ||
        frame->color_range != AVCOL_RANGE_MPEG) return 0;
    int ok = 0;
    AVFilterGraph *graph = avfilter_graph_alloc();
    AVFrame *out = av_frame_alloc();
    if (!graph || !out) goto done;
    graph->nb_threads = 1;
    avfilter_graph_set_auto_convert(graph, AVFILTER_AUTO_CONVERT_NONE);
    AVFilterContext *source = NULL;
    char input[128], linear[192];
    snprintf(input, sizeof(input), "video_size=%dx%d:pix_fmt=%d:time_base=1/1:pixel_aspect=1/1",
        frame->width, frame->height, frame->format);
    snprintf(linear, sizeof(linear), "w=%d:h=%d:pin=2020:min=2020_ncl:tin=%d:rin=limited:"
        "t=linear:p=709:m=gbr:r=full:npl=100", w, h, frame->color_trc);
    if (!append(graph, &source, "buffer", "in", input)) goto done;
    AVFilterContext *last = source;
    // Scale before allocating floating point surfaces. Use a fixed 100 nit
    // SDR reference and 1,000 nit nominal peak for reproducible previews.
    if (!append(graph, &last, "zscale", "linear", linear) ||
        !append(graph, &last, "format", "float", "pix_fmts=gbrpf32le") ||
        !append(graph, &last, "tonemap", "map", "tonemap=hable:desat=0:peak=10") ||
        !append(graph, &last, "zscale", "srgb", "t=iec61966-2-1:p=709:m=gbr:r=full:dither=ordered") ||
        !append(graph, &last, "format", "bytes", "pix_fmts=gbrp") ||
        !append(graph, &last, "buffersink", "out", NULL) ||
        avfilter_graph_config(graph, NULL) < 0) goto done;
    frame->pts = 0;
    if (av_buffersrc_add_frame_flags(source, frame, AV_BUFFERSRC_FLAG_KEEP_REF) < 0 ||
        av_buffersink_get_frame(last, out) < 0 || out->format != AV_PIX_FMT_GBRP ||
        out->width != w || out->height != h) goto done;
    for (int c = 0; c < 3; c++)
        if (!out->data[c] || out->linesize[c] < w || out->linesize[c] > 65536) goto done;
    for (int y = 0; y < h; ++y) {
        uint8_t *dest = rgba + y * stride;
        for (int x = 0; x < w; ++x) {
            *dest++ = out->data[2][y * out->linesize[2] + x];
            *dest++ = out->data[0][y * out->linesize[0] + x];
            *dest++ = out->data[1][y * out->linesize[1] + x];
            *dest++ = 255;
        }
    }
    ok = 1;
done:
    av_frame_free(&out);
    avfilter_graph_free(&graph);
    return ok;
}
