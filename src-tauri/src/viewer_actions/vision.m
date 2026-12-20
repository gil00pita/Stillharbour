#import <AppKit/AppKit.h>
#import <Vision/Vision.h>

size_t viewer_recognize(const uint8_t *bytes, size_t length, uint8_t *output, size_t capacity) {
    @autoreleasepool {
        NSData *png = [NSData dataWithBytes:bytes length:length];
        VNImageRequestHandler *handler = [[VNImageRequestHandler alloc] initWithData:png options:@{}];
        VNRecognizeTextRequest *request = [VNRecognizeTextRequest new];
        request.recognitionLevel = VNRequestTextRecognitionLevelAccurate;
        if (@available(macOS 13.0, *)) request.automaticallyDetectsLanguage = YES;
        if (![handler performRequests:@[request] error:nil]) return SIZE_MAX;
        NSMutableArray *lines = [NSMutableArray array];
        for (VNRecognizedTextObservation *item in request.results) {
            NSString *line = [item topCandidates:1].firstObject.string;
            if (line) [lines addObject:line];
        }
        NSData *result = [[lines componentsJoinedByString:@"\n"] dataUsingEncoding:NSUTF8StringEncoding];
        if (!result || result.length > capacity) return SIZE_MAX;
        [result getBytes:output length:result.length];
        return result.length;
    }
}

bool viewer_background(const uint8_t *path, size_t length) {
    @autoreleasepool {
        NSString *name = [[NSFileManager defaultManager] stringWithFileSystemRepresentation:(const char *)path length:length];
        if (!name) return false;
        NSURL *url = [NSURL fileURLWithPath:name];
        __block BOOL applied = NO;
        dispatch_sync(dispatch_get_main_queue(), ^{
            NSScreen *screen = NSScreen.mainScreen;
            if (screen) applied = [NSWorkspace.sharedWorkspace setDesktopImageURL:url forScreen:screen options:@{} error:nil];
        });
        return applied;
    }
}

bool viewer_open(const uint8_t *path, size_t length, bool preview) {
    @autoreleasepool {
        NSString *name = [[NSFileManager defaultManager] stringWithFileSystemRepresentation:(const char *)path length:length];
        if (!name) return false;
        NSURL *url = [NSURL fileURLWithPath:name];
        NSWorkspace *workspace = NSWorkspace.sharedWorkspace;
        NSURL *app = preview ? [workspace URLForApplicationWithBundleIdentifier:@"com.apple.Preview"]
                             : [workspace URLForApplicationToOpenURL:url];
        if (!app) return false;
        dispatch_semaphore_t done = dispatch_semaphore_create(0);
        __block BOOL opened = NO;
        [workspace openURLs:@[url] withApplicationAtURL:app configuration:[NSWorkspaceOpenConfiguration configuration]
          completionHandler:^(NSRunningApplication *application, NSError *error) {
            opened = application != nil && error == nil;
            dispatch_semaphore_signal(done);
        }];
        return dispatch_semaphore_wait(done, dispatch_time(DISPATCH_TIME_NOW, 30 * NSEC_PER_SEC)) == 0 && opened;
    }
}
