export type DrawingToolType =
  | 'cursor'
  | 'trendline'
  | 'arrow'
  | 'ray'
  | 'horizontal'
  | 'rectangle'
  | 'fib'
  | 'long'
  | 'short'
  | 'brush'
  | 'text'
  | 'measure'
  | 'eraser';

export interface DrawingPoint {
  time: number;
  price: number;
}

export interface DrawingItem {
  id: string;
  type: Exclude<DrawingToolType, 'cursor' | 'eraser' | 'measure'>;
  points: DrawingPoint[];
  color: string;
  lineWidth: number;
  text?: string;
}
