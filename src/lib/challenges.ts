import type { TestCase } from "./sandbox";

/**
 * Broken-code challenges. Each ships a `solution` function with a real,
 * specific bug, plus tests that expose it. `category` is the key the agent uses
 * to retrieve relevant past "lessons" from memory.
 */
export type Challenge = {
  id: string;
  title: string;
  category: string;
  prompt: string; // what the function should do
  brokenSource: string;
  tests: TestCase[];
};

export const CHALLENGES: Challenge[] = [
  {
    id: "sum-range",
    title: "Inclusive range sum",
    category: "off-by-one",
    prompt: "solution(a, b) returns the sum of all integers from a to b, inclusive.",
    brokenSource: `function solution(a, b) {
  let total = 0;
  for (let i = a; i < b; i++) total += i; // bug: excludes b
  return total;
}`,
    tests: [
      { input: [1, 5], expected: 15 },
      { input: [3, 3], expected: 3 },
      { input: [0, 10], expected: 55 },
    ],
  },
  {
    id: "is-palindrome",
    title: "Case/space-insensitive palindrome",
    category: "string-normalization",
    prompt:
      "solution(s) returns true if s is a palindrome ignoring case and spaces, else false.",
    brokenSource: `function solution(s) {
  // bug: no normalization — fails on case and spaces
  return s === s.split('').reverse().join('');
}`,
    tests: [
      { input: ["racecar"], expected: true },
      { input: ["Race car"], expected: true },
      { input: ["hello"], expected: false },
      { input: ["A man a plan a canal Panama"], expected: true },
    ],
  },
  {
    id: "dedupe-keep-order",
    title: "Deduplicate, preserve order",
    category: "collections",
    prompt:
      "solution(arr) returns a new array with duplicates removed, keeping first-seen order.",
    brokenSource: `function solution(arr) {
  // bug: sorts, which destroys original order
  return Array.from(new Set(arr)).sort();
}`,
    tests: [
      { input: [[3, 1, 2, 1, 3]], expected: [3, 1, 2] },
      { input: [["b", "a", "b", "c"]], expected: ["b", "a", "c"] },
      { input: [[1, 1, 1]], expected: [1] },
    ],
  },
];

export function getChallenge(id: string): Challenge | undefined {
  return CHALLENGES.find((c) => c.id === id);
}
