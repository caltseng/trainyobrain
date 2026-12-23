export function NumberOptions({ min, max }: { min: number; max: number }) {
  return Array.from({ length: max - min + 1 }, (_, index) => {
    const value = min + index;
    return <option key={value} value={value}>{value}</option>;
  });
}
