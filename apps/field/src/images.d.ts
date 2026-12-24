/** A picture of the app's own (`assets`): Metro hands back what an `Image` takes as its source. */
declare module '*.png' {
  import type { ImageSourcePropType } from 'react-native';
  const source: ImageSourcePropType;
  export default source;
}
