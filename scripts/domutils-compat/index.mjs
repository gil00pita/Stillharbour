// cheerio-select 2 and css-select 5 expect isTag on the domutils adapter.
// domutils 4 leaves that predicate to domhandler.
export * from 'domutils-upstream';
export { isTag } from 'domhandler';
