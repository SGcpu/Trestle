export const EASE_TRUSS = [0.22, 1, 0.36, 1] as const;

export const SPRING_SNAPPY = {
  type: 'spring' as const,
  stiffness: 420,
  damping: 34,
  mass: 0.8,
};

export const VIEWPORT_ONCE = {
  once: true,
  amount: 0.2,
} as const;
