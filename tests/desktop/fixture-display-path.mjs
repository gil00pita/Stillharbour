// Generated desktop fixtures use local drives. Native responses keep the Windows
// extended path prefix, while the UI shows the ordinary drive spelling.
export function fixtureDisplayPath(nativePath) {
  return nativePath.replace(/^\\\\\?\\(?=[a-z]:\\)/i, '');
}
