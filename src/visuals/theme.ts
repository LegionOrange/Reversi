export type RoomTheme = "studio" | "home";

export const ROOM_THEME_OPTIONS: { value: RoomTheme; label: string; detail: string }[] = [
  { value: "studio", label: "Studio", detail: "Procedurell studio med radiell ljuspool och charcoal-sten." },
  { value: "home", label: "Hemma", detail: "Mjukt fönsterljus, ljust träbord, linneduk, böcker, kaffe och växter." },
];

export function isRoomTheme(value: string | null): value is RoomTheme {
  return value === "studio" || value === "home";
}
