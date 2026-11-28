// "hacia X | hacia Y": the two directions of a line, the same control wherever a line is shown.
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

type Props = {
  directions: readonly { direction: 0 | 1; headsign: string }[];
  value: 0 | 1;
  onChange: (direction: 0 | 1) => void;
};

export default function DirectionPicker({ directions, value, onChange }: Props) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      spacing={0}
      className="w-full"
      aria-label="Sentido"
      value={String(value)}
      onValueChange={(next) => {
        if (next === '0' || next === '1') onChange(next === '0' ? 0 : 1);
      }}
    >
      {directions.map((each) => (
        <ToggleGroupItem
          key={each.direction}
          value={String(each.direction)}
          className="h-auto min-h-11 flex-1 shrink px-3 py-1.5 text-base leading-tight font-semibold whitespace-normal data-[state=on]:bg-primary data-[state=on]:font-extrabold data-[state=on]:text-primary-foreground data-[state=on]:hover:bg-primary"
        >
          hacia {each.headsign}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
