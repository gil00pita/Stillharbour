// Cheerio's selector engine still reads isTag from the domutils namespace.
// domutils 4 removed that re-export. Use the predicate from Cheerio's DOM model.
export * from 'domutils';
export { isTag } from 'domhandler';
