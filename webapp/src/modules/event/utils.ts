export const taggedItemsKey = (tags: string[]): string =>
  [...tags]
    .map(tag => tag.toLowerCase())
    .sort()
    .join(',')
