// Is a folder one that a program copies to a cloud, or a folder on a network? Only the usual names of the usual programs are
// known: "undefined" says that nothing was recognised, and never that the folder is only on this computer.

type Known = readonly [cloud: string, folder: RegExp];

// The name of one folder of the path, in small letters.
const CLOUDS: ReadonlyArray<Known> = [
  ['OneDrive', /^onedrive(?: ?-.*)?$/],
  ['iCloud', /^(?:icloud ?drive|mobile documents|com~apple~clouddocs)$/],
  ['Dropbox', /^dropbox(?: \(.*\)|-.*)?$/],
  ['Google Drive', /^(?:google ?drive(?:-.*)?|my drive)$/],
  ['Box', /^box(?: sync|-box)?$/],
  ['Nextcloud', /^(?:nextcloud|owncloud)$/],
  ['a network folder', /^gvfs$/],
  // The folder of a Mac for each cloud program.
  ['a cloud', /^cloudstorage$/],
];
const NETWORK = /^\/\/(?:[^/?.]|\?\/unc\/)/;

const plain = (folder: string): string => folder.replaceAll('\\', '/').toLowerCase().replace(/\/$/, '');

const cloudIn = (folder: string, oneDrives: ReadonlyArray<string>): string | undefined => {
  const path = plain(folder);
  if (oneDrives.some((one) => `${path}/`.startsWith(`${one}/`))) return 'OneDrive';
  const names = path.split('/');
  const known = CLOUDS.find(([, name]) => names.some((one) => name.test(one)));
  return known?.[0] ?? (NETWORK.test(path) ? 'a network folder' : undefined);
};

// `folders`: each path of one folder, as it was given and with no links. `oneDrives`: what Windows says about OneDrive.
export const cloudOf = (folders: ReadonlyArray<string>, oneDrives: ReadonlyArray<string> = []): string | undefined => {
  const known = oneDrives.map((one) => plain(one)).filter((one) => one !== '');
  return folders.map((folder) => cloudIn(folder, known)).find((cloud) => cloud !== undefined);
};
