import type { VideoSupport } from '../../bindings';

export type SupportCheck = { native: VideoSupport | null; codecs: string[] };

// This is what the current WebView advertises for direct playback. An
// empty answer is a limitation of the player, not proof of a missing OS package.
export function unavailableCodecs(media: Pick<HTMLVideoElement, 'canPlayType'>) {
  const codecs: string[] = [];
  const supports = (codec: string) =>
    Boolean(media.canPlayType('video/mp4; codecs="' + codec + '"'));
  if (!supports('avc1.42E01E')) codecs.push('H.264');
  if (!media.canPlayType('audio/mp4; codecs="mp4a.40.2"')) codecs.push('AAC');
  if (!supports('hvc1.1.6.L93.B0') && !supports('hev1.1.6.L93.B0')) codecs.push('HEVC');
  else if (!supports('hvc1.2.4.L153.B0') && !supports('hev1.2.4.L153.B0'))
    codecs.push('10-bit HEVC');
  return codecs;
}

export function videoNotice({ native, codecs }: SupportCheck) {
  const notes: string[] = [];
  let install = false;
  if (!native || (native.platform === 'windows' && native.decoder === 'unknown')) {
    notes.push('Stillharbour couldn’t verify the video decoder. Check again in a moment.');
  } else if (native.platform === 'windows' && native.decoder !== 'ready') {
    install = true;
    notes.push(
      native.decoder === 'missing'
        ? 'VLC wasn’t found. Install 64-bit VLC 3 in Program Files for more video previews and AVI playback.'
        : 'Stillharbour couldn’t load the VLC decoder or its plug-ins. Repair or reinstall 64-bit VLC 3 in Program Files.',
    );
  } else if (native.platform !== 'other' && !native.vlc) {
    install = true;
    notes.push(
      'VLC wasn’t found in ' +
        (native.platform === 'macos' ? 'Applications' : 'Program Files') +
        '. Install it to use Open with → VLC.',
    );
  }
  if (codecs.length) {
    notes.push(
      'The built-in player may not support ' +
        codecs.join(', ') +
        '.' +
        (native && native.platform !== 'other' && native.vlc
          ? ' Try Open with → VLC for affected videos.'
          : ''),
    );
  }
  return { message: notes.join(' '), install };
}
