import { readFileSync } from "node:fs";

// laravel/boost's GuidelineWriter matches /<laravel-boost-guidelines>.*?<\/laravel-boost-guidelines>/s.
const BOOST_OPEN = "<laravel-boost-guidelines>";
const BOOST_CLOSE = "</laravel-boost-guidelines>";

/** Read-only: true when the file holds a block that Laravel Boost's writer would match. */
export function hasLaravelBoostBlock(filePath: string): boolean {
  const content = readFileSync(filePath);
  const start = content.indexOf(BOOST_OPEN);
  return start >= 0 && content.indexOf(BOOST_CLOSE, start + BOOST_OPEN.length) >= 0;
}
