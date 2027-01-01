// A text of the repository that the build puts into the bundle as it is.
declare module "*.md?raw" {
  const text: string;
  export default text;
}
