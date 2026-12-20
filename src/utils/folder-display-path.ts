// Display only. Native operations still use the original selection or root ID.
export function folderDisplayPath(path: string): string {
  if (!path.startsWith('\\\\?\\')) return path;
  const location = path.slice(4);
  if (/^[a-z]:\\/i.test(location)) return location;
  if (/^UNC\\[^\\]+\\[^\\]+/i.test(location)) return '\\\\' + location.slice(4);
  // A volume GUID or device namespace has no equivalent drive spelling.
  return path;
}
