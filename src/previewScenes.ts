import { SECTIONS, type Spot } from './previewSpots'

/**
 * A few real places to check one icon in at a glance, picked from the full list of places.
 * The full list stays in the Audit view.
 */
const SCENE_SPOTS: { title: string; names: string[] }[] = [
  { title: 'Tab bar', names: ['Tab bar · selected', 'Tab bar · not selected'] },
  { title: 'Toolbar', names: ['Header Back / X', 'Header circle button', 'Header button · prominent action', 'System nav bar (ToolbarIcon)'] },
  { title: 'List row', names: ['Row icon · Profile and Activity rows', 'Row icon · choice rows', 'Menu and swipe actions (menuIcon)'] },
  { title: 'Buttons', names: ['CircleIconButton', 'CircleIconButton · prominent', 'LabelledChoiceChip · on', 'Floating + (Activity)'] },
  { title: 'Small marks', names: ['Label(_:icon:) / Button(_:icon:)', 'Info bullet icon', 'Small mark · Home check-in tick'] },
]

const ALL: Spot[] = SECTIONS.flatMap((s) => s.spots)

export type Scene = { title: string; spots: Spot[] }

export const SCENES: Scene[] = SCENE_SPOTS.map((s) => ({
  title: s.title,
  spots: s.names.map((n) => ALL.find((x) => x.name === n)).filter((x): x is Spot => !!x),
}))

/** Names a scene asks for that the list of places doesn't have; empty unless a place was renamed. */
export const missingSceneSpots = () => SCENE_SPOTS.flatMap((s) => s.names.filter((n) => !ALL.some((x) => x.name === n)))
