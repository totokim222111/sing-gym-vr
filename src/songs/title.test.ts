import { expect, it } from 'vitest';
import { displayTitle } from './format';

it('drops the video id and the file note from a downloaded title', () => {
  expect(displayTitle('Blue Lantern (Original) by Someone [Qa7-3Xk9wZp]')).toBe('Blue Lantern (Original) by Someone');
  expect(displayTitle('Morning Run (Audio) [HjTqRvLmXKs]')).toBe('Morning Run');
  expect(displayTitle('Night Ring (From ＂Film＂) (Official Audio) [zx8mnb52cVK]')).toBe('Night Ring (From "Film")');
  expect(displayTitle('Step Up (Lights On The Hill) [bnWwwKTGKRT]')).toBe('Step Up (Lights On The Hill)');
  expect(displayTitle('Copper (Lyrics) [_kFRS_GHpt4]')).toBe('Copper');
});

it('keeps everything that names the song', () => {
  for (const title of ['Paper Boat [Music Box]', 'Drum Hall [Starlight Remix]', 'Live [Anniversary]', 'Live [Performance]',
    'Seventh (7 элемент) - Studio Version', 'Morning Run (Extended Mix)', 'Audio', '(Official Audio)', '곡 이름 (비디오 게임)'])
    expect(displayTitle(title)).toBe(title);
});
