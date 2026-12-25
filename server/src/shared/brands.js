// Brand to category, used by the site score and by the map colours. Only copy.
const JEWEL = ['Tanishq', 'Mia', 'CaratLane', 'Zoya'];
export const CATEGORIES = ['Jewellery', 'Watches', 'Eyewear', 'Sarees'];
export const categoryOf = (brand) =>
  JEWEL.some((j) => brand.startsWith(j))
    ? 'Jewellery'
    : brand === 'Titan Eye+'
      ? 'Eyewear'
      : brand === 'Taneira'
        ? 'Sarees'
        : 'Watches';
