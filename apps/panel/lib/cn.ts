import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

// shadcn/ui default `cn` helper — merges Tailwind classes with deduping.
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
