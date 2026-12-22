// The radio's running order and volume steps (data/radio.ts). What it does in free roam: tests/radio_roam.ts.
import { STATIONS, songAt, volumeStep } from "../data/radio";

test("a station plays every song once before any again, and never one twice running", () => {
  STATIONS.forEach((s, i) => {
    const count = s.songs.length;
    let last = -1;
    for (let round = 0; round < 40; round++) {
      const played = [...Array(count).keys()].map((k) => songAt(i, round * count + k));
      expect(new Set(played).size).toBe(count);
      for (const song of played) {
        expect(song).not.toBe(last);
        last = song;
      }
    }
  });
});

test("each time through is in a new order", () => {
  STATIONS.forEach((s, i) => {
    const count = s.songs.length;
    if (count <= 2) return;
    const round = (r) => [...Array(count).keys()].map((k) => songAt(i, r * count + k)).join();
    expect(round(0)).not.toBe(round(1));
    expect(round(1)).not.toBe(round(2));
  });
});

test("every song has a title, a length, and a title of its own", () => {
  const titles = STATIONS.flatMap((s) => s.songs.map(([title]) => title));
  expect(new Set(titles).size).toBe(titles.length);
  for (const s of STATIONS) for (const [, seconds] of s.songs) expect(seconds).toBeGreaterThan(60);
});

test("ten presses take the volume from full to off, and it stops there", () => {
  let v = 1;
  for (let i = 0; i < 10; i++) v = volumeStep(v, -1);
  expect(v).toBe(0);
  expect(volumeStep(0, -1)).toBe(0);
  expect(volumeStep(1, 1)).toBe(1);
  expect(volumeStep(0.35, 1)).toBeCloseTo(0.5, 5);
});
