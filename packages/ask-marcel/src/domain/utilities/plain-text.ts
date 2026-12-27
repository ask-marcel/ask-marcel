// A text of a stranger (the name in a mail) for a file that the owner and the AI read: on one line, with no sign that nobody
// sees, such as one that turns the text around, and not longer than `longest`.
export const plainText = (text: string, longest: number): string =>
  Iterator.from(
    text
      .replaceAll(/\p{Cf}/gu, '')
      .replaceAll(/[\p{C}\p{Z}]+/gu, ' ')
      .trim()
  )
    .take(longest)
    .toArray()
    .join('')
    .trim();
