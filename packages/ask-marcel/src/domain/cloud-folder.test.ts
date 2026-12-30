import { describe, expect, it } from 'bun:test';
import { cloudOf } from './cloud-folder.ts';

describe('a folder that a cloud copies', () => {
  it.each([
    'onedriver',
    'my icloud drive',
    'icloud drive old',
    'olddropbox',
    'dropboxes',
    'not my drive',
    'my drives',
    'xbox',
    'my-nextcloud',
    'nextcloud-notes',
    'mygvfs',
    'gvfs2',
  ])('is not each folder with a name like it: %s', (name) => {
    expect(cloudOf([`/home/kim/${name}/x`])).toBeUndefined();
  });

  it.each(['mycloudstorage', 'cloudstorage2', '/server/share'])('is not each folder with a name like it, also %s', (name) => {
    expect(cloudOf([`/home/kim/${name}`])).toBeUndefined();
  });

  it.each([
    ['C:/Users/kim/OneDrive/Documents/Marcel/backups', 'OneDrive'],
    [String.raw`C:\Users\kim\OneDrive - Contoso\Marcel`, 'OneDrive'],
    ['/c/Users/kim/onedrive/Marcel', 'OneDrive'],
    ['/Users/kim/Library/CloudStorage/OneDrive-Contoso/x', 'OneDrive'],
    ['/Users/kim/Library/Mobile Documents/com~apple~CloudDocs/x', 'iCloud'],
    ['C:/Users/kim/iCloudDrive', 'iCloud'],
    ['/home/kim/Dropbox', 'Dropbox'],
    ['/home/kim/Dropbox (Fabrikam)/x', 'Dropbox'],
    ['/Users/kim/Library/CloudStorage/GoogleDrive-kim@fabrikam.example/My Drive', 'Google Drive'],
    ['/Users/kim/Library/CloudStorage/GoogleDrive-kim@fabrikam.example/Shared drives/Offers', 'Google Drive'],
    ['G:/My Drive/x', 'Google Drive'],
    ['/home/kim/GoogleDrive', 'Google Drive'],
    ['/home/kim/Dropbox-Fabrikam/x', 'Dropbox'],
    ['/home/kim/Google Drive', 'Google Drive'],
    ['/Users/kim/Library/CloudStorage/Box-Box/x', 'Box'],
    ['C:/Users/kim/Box/x', 'Box'],
    ['C:/Users/kim/Box Sync/x', 'Box'],
    ['/home/kim/Nextcloud/x', 'Nextcloud'],
    ['/home/kim/ownCloud/x', 'Nextcloud'],
    ['/Users/kim/Library/CloudStorage/Other-Drive/x', 'a cloud'],
    [String.raw`\\server\share\kim`, 'a network folder'],
    ['//server/share/kim', 'a network folder'],
    [String.raw`\\?\UNC\server\share`, 'a network folder'],
    ['/run/user/1000/gvfs/smb-share:server=x,share=y/kim', 'a network folder'],
  ])('%s is in %s', (folder, cloud) => {
    expect(cloudOf([folder])).toBe(cloud);
  });

  it.each(['C:/Users/kim/Documents/Marcel', '/home/kim/marcel/backups', String.raw`\\?\C:\work`, 'D:/', '/home/kim/boxes/x', '/home/kim/my-onedrive-notes', '/media/kim/USB'])(
    '%s is not known as one',
    (folder) => {
      expect(cloudOf([folder])).toBeUndefined();
    }
  );

  it('is seen through a link too: one of the paths of the folder is enough', () => {
    expect(cloudOf(['/home/kim/marcel', '/home/kim/Dropbox/marcel'])).toBe('Dropbox');
  });

  it('is seen by the folder that Windows names for OneDrive, whatever its name', () => {
    const known = ['D:\\Wolke\\', ''];

    expect(cloudOf(['d:/wolke/Marcel'], known)).toBe('OneDrive');
    expect(cloudOf(['D:/Wolke'], known)).toBe('OneDrive');
    expect(cloudOf(['D:/Wolken/Marcel'], known)).toBeUndefined();
    expect(cloudOf(['/home/kim'], known)).toBeUndefined();
  });
});
