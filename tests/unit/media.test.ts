// Images, videos and video links of a paper. SYNTHETIC data only.
import { describe, expect, it } from 'vitest';
import { Engine } from '../../src/core/engine';
import { addFileMediaOps, addLinkOps, deleteMediaOps, kindOf, mediaOf, mediaPath, rejectReason, videoEmbed } from '../../src/modules/media/media';
import { deletePapersOps } from '../../src/modules/list/ops';

const paper = { title: 'A', doi: '10.5555/a', date: '2025', year: 2025, venue: 'V', kind: 'Journal', authors: [], origin: 'seed' };

describe('media', () => {
  it('recognises YouTube / Vimeo links (privacy-friendly embed, start time)', () => {
    expect(videoEmbed('https://youtu.be/dQw4w9WgXcQ?t=42')).toMatchObject({ provider: 'YouTube', embed: 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?start=42' });
    expect(videoEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.id).toBe('dQw4w9WgXcQ');
    expect(videoEmbed('https://www.youtube.com/shorts/abcdef12345')?.id).toBe('abcdef12345');
    expect(videoEmbed('https://vimeo.com/123456789')).toMatchObject({ provider: 'Vimeo', embed: 'https://player.vimeo.com/video/123456789' });
    expect(videoEmbed('https://example.org/x.mp4')).toBeNull();
    expect(videoEmbed('not a url')).toBeNull();
  });
  it('file kinds and limits', () => {
    expect(kindOf({ type: 'image/png', name: 'a.png' })).toBe('image');
    expect(kindOf({ type: '', name: 'clip.MP4' })).toBe('video');
    expect(kindOf({ type: 'application/pdf', name: 'a.pdf' })).toBeNull();
    expect(rejectReason({ type: 'video/mp4', name: 'big.mp4', size: 201 * 1048576 })).toContain('200 MB');
    expect(rejectReason({ type: 'image/jpeg', name: 'p.jpg', size: 1000 })).toBe('');
  });
  it('add, unique paths, delete moves the file to trash; deleting the paper takes its media', () => {
    const e = new Engine();
    e.apply([{ op: 'set', col: 'papers', id: 'A', doc: paper }]);
    const a = addFileMediaOps('A', 'image', 'fig 1.png', mediaPath(e.collections, 'fig 1.png'), 'd1', 10, 'image/png');
    e.apply(a.ops);
    expect(mediaPath(e.collections, 'fig 1.png')).toBe('media/fig_1_2.png');
    e.apply(addLinkOps('A', 'https://youtu.be/dQw4w9WgXcQ')!.ops);
    expect(mediaOf(e.collections, 'A').map(m => m.kind)).toEqual(['image', 'link']);
    expect(deleteMediaOps(e.collections, a.id)[0]).toEqual({ op: 'file', kind: 'trash', from: 'media/fig_1.png', to: 'trash/fig_1.png', driveId: 'd1' });
    e.apply(deletePapersOps(e.collections, ['A']));
    expect(mediaOf(e.collections, 'A')).toEqual([]);
  });
});
