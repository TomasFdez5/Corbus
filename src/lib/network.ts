// Build-time access to the generated shapes and trip paths. Only the prerendered /datos/* files
// import this, so the shapes never reach the server functions.
import pathsJson from '@/data/gtfs/paths.json';
import shapesJson from '@/data/gtfs/shapes.json';
import { pathsSchema, shapesSchema, type Shapes, type TripPath } from '@/domain/gtfs/schema';

const shapes: Shapes = shapesSchema.parse(shapesJson);
const paths: readonly TripPath[] = pathsSchema.parse(pathsJson);

export function getShapes(): Shapes {
  return shapes;
}

export function getPaths(): readonly TripPath[] {
  return paths;
}
