/**
 * Starter sets: lists of icon names to begin a library with. Names only, written for this app;
 * every drawing is made fresh in the library's own style.
 */

export type StarterSet = { id: string; name: string; blurb: string; names: string[] }

export const STARTER_SETS: StarterSet[] = [
  {
    id: 'essentials',
    name: 'Essentials',
    blurb: 'The everyday icons almost every app needs.',
    names: [
      'Home', 'Search', 'Settings', 'User', 'Users', 'Add', 'Remove', 'Close', 'Check', 'Menu',
      'More horizontal', 'More vertical', 'Chevron left', 'Chevron right', 'Chevron up', 'Chevron down',
      'Arrow left', 'Arrow right', 'Arrow up', 'Arrow down', 'Edit', 'Delete', 'Share', 'Download',
      'Upload', 'Copy', 'Link', 'External link', 'Filter', 'Sort', 'Refresh', 'Info', 'Warning',
      'Error', 'Help', 'Bell', 'Mail', 'Calendar', 'Clock', 'Heart', 'Star', 'Bookmark', 'Lock',
      'Unlock', 'Eye', 'Eye off', 'Image', 'File', 'Folder', 'Log out', 'Log in', 'Sun', 'Moon',
      'Globe', 'Phone', 'Camera', 'Map pin', 'Tag', 'Send', 'Message', 'Grid', 'List', 'Save',
      'Undo', 'Redo',
    ],
  },
  {
    id: 'navigation',
    name: 'Arrows and navigation',
    blurb: 'Moving around: arrows, expand and collapse, paging.',
    names: [
      'Arrow up right', 'Arrow down left', 'Chevrons left', 'Chevrons right', 'Expand', 'Collapse',
      'Maximize', 'Minimize', 'Move', 'Rotate left', 'Rotate right', 'Swap', 'Return', 'First page',
      'Last page', 'Back to top', 'Drag handle', 'Sidebar', 'Layout', 'Compass',
      'Arrow up left', 'Arrow down right', 'Corner up left', 'Corner up right', 'Corner down left',
      'Corner down right', 'Chevrons up', 'Chevrons down', 'Refresh ccw', 'Zoom in', 'Zoom out',
      'Fit to screen', 'Panel left', 'Panel right', 'Breadcrumb', 'Signpost', 'Navigation', 'Locate',
      'Home pin',
    ],
  },
  {
    id: 'media',
    name: 'Media',
    blurb: 'Players, sound and video.',
    names: [
      'Play', 'Pause', 'Stop', 'Skip forward', 'Skip back', 'Rewind', 'Fast forward', 'Volume',
      'Volume off', 'Microphone', 'Microphone off', 'Video', 'Video off', 'Music', 'Shuffle',
      'Repeat', 'Cast', 'Fullscreen', 'Subtitles', 'Playlist',
      'Stop circle', 'Play circle', 'Pause circle', 'Headphones', 'Speaker', 'Radio', 'Podcast',
      'Album', 'Film', 'Clapperboard', 'Picture in picture', 'Airplay', 'Equalizer', 'Volume low',
      'Volume high', 'Record', 'Live', 'Image gallery', 'Camera off', 'Soundwave',
    ],
  },
  {
    id: 'files',
    name: 'Files and documents',
    blurb: 'Documents, folders, storage and printing.',
    names: [
      'File text', 'File add', 'Folder open', 'Folder add', 'Archive', 'Clipboard', 'Paperclip',
      'Print', 'Cloud', 'Cloud upload', 'Cloud download', 'Scan', 'Inbox', 'Note', 'Book', 'Trash',
      'File minus', 'File check', 'File search', 'File code', 'File image', 'File video', 'File audio',
      'File spreadsheet', 'File PDF', 'File lock', 'Folder minus', 'Folder shared', 'Folder lock',
      'Files', 'Hard drive', 'Save as', 'Export', 'Import', 'Attachment', 'Sticky note', 'Notebook',
      'Bookmark add', 'History', 'Version',
    ],
  },
  {
    id: 'commerce',
    name: 'Shopping and money',
    blurb: 'Carts, payments and delivery.',
    names: [
      'Cart', 'Shopping bag', 'Credit card', 'Wallet', 'Receipt', 'Gift', 'Price tag', 'Percent',
      'Truck', 'Store', 'Coin', 'Bank', 'Barcode', 'Package', 'Return',
      'Cart add', 'Cart remove', 'Basket', 'Coupon', 'Discount', 'Dollar', 'Euro', 'Pound', 'Bitcoin',
      'Piggy bank', 'Invoice', 'Calculator', 'Cash', 'Card tap', 'QR code', 'Shipping box', 'Delivery',
      'Pickup', 'Refund', 'Subscription', 'Order', 'Sale tag', 'Scale',
    ],
  },
  {
    id: 'people',
    name: 'People and social',
    blurb: 'Accounts, reactions and sharing.',
    names: [
      'User add', 'User remove', 'User check', 'Team', 'Profile card', 'Thumbs up', 'Thumbs down',
      'Comment', 'At sign', 'Hashtag', 'Badge', 'Crown', 'Handshake', 'Smile',
      'User minus', 'User x', 'User circle', 'User settings', 'Users group', 'Contact', 'ID card',
      'Like', 'Love', 'Follow', 'Unfollow', 'Mention', 'Verified', 'Award', 'Trophy', 'Medal', 'Party',
      'Wave', 'Group chat', 'Share social', 'Invite', 'Leave',
    ],
  },
  {
    id: 'communication',
    name: 'Communication',
    blurb: 'Chat, calls and notifications.',
    names: [
      'Chat', 'Chats', 'Phone call', 'Phone off', 'Voicemail', 'Reply', 'Forward', 'Bell off',
      'Megaphone', 'Feed', 'Wifi', 'Video call',
      'Mail open', 'Mail send', 'Mail unread', 'Inbox in', 'Outbox', 'Message circle',
      'Message square', 'Message plus', 'Typing', 'Quote reply', 'Phone incoming', 'Phone outgoing',
      'Phone missed', 'Video camera', 'Broadcast', 'Rss', 'Antenna', 'Signal', 'Notification',
      'Speech bubble', 'Translate', 'Contact book',
    ],
  },
  {
    id: 'devices',
    name: 'Devices and system',
    blurb: 'Hardware, power and developer tools.',
    names: [
      'Laptop', 'Desktop', 'Mobile', 'Tablet', 'Watch', 'Keyboard', 'Mouse', 'Printer', 'Battery',
      'Battery low', 'Bluetooth', 'Power', 'Plug', 'Chip', 'Server', 'Database', 'Terminal', 'Code',
      'Bug', 'Monitor', 'TV', 'Speaker device', 'Camera device', 'Gamepad', 'Headset', 'Router', 'Usb', 'Cpu',
      'Memory', 'Hard disk', 'Cloud server', 'Network', 'Git branch', 'Git commit', 'Git merge',
      'Pull request', 'Webhook', 'API', 'Command', 'Toggle on', 'Toggle off', 'Sliders', 'Wrench',
      'Tool',
    ],
  },
  {
    id: 'editing',
    name: 'Editing and text',
    blurb: 'Text formatting and drawing tools.',
    names: [
      'Bold', 'Italic', 'Underline', 'Strikethrough', 'Align left', 'Align center', 'Align right',
      'Bulleted list', 'Numbered list', 'Quote', 'Text', 'Heading', 'Pen', 'Pencil', 'Eraser', 'Crop',
      'Layers', 'Palette', 'Brush',
      'Align justify', 'Indent', 'Outdent', 'Line height', 'Font size', 'Text color', 'Highlight',
      'Link add', 'Link remove', 'Code block', 'Table add', 'Image add', 'Divider', 'Checklist',
      'Superscript', 'Subscript', 'Clear formatting', 'Pen tool', 'Bezier', 'Shapes', 'Ruler',
      'Grid layout', 'Frame', 'Pipette', 'Spray', 'Magic wand', 'Scissors', 'Paint bucket',
    ],
  },
  {
    id: 'charts',
    name: 'Charts and data',
    blurb: 'Dashboards and numbers.',
    names: [
      'Bar chart', 'Line chart', 'Pie chart', 'Trending up', 'Trending down', 'Activity', 'Gauge', 'Table', 'Dashboard', 'Target',
      'Area chart', 'Scatter chart', 'Donut chart', 'Candlestick', 'Histogram', 'Funnel', 'Heatmap',
      'Sparkline', 'KPI', 'Leaderboard', 'Percent up', 'Percent down', 'Report', 'Spreadsheet',
      'Filter list', 'Sort up', 'Sort down', 'Goal', 'Milestone', 'Timeline',
      'Pulse',
    ],
  },
  {
    id: 'weather',
    name: 'Weather and nature',
    blurb: 'Forecasts and the outdoors.',
    names: [
      'Cloudy', 'Rain', 'Snow', 'Wind', 'Lightning', 'Thermometer', 'Umbrella', 'Leaf', 'Drop', 'Sunrise',
      'Partly cloudy', 'Cloud sun', 'Cloud moon', 'Drizzle', 'Storm', 'Hail', 'Fog', 'Tornado',
      'Hurricane', 'Snowflake', 'Sunset', 'Moonrise', 'Rainbow', 'Stars', 'Mountain', 'Tree', 'Flower',
      'Sprout', 'Waves', 'Fire', 'Air quality', 'UV index',
    ],
  },
  {
    id: 'time',
    name: 'Time and calendar',
    blurb: 'Dates, schedules, reminders and timers.',
    names: [
      'Calendar add', 'Calendar check', 'Calendar remove', 'Calendar days', 'Calendar week', 'Clock alert', 'Alarm', 'Timer',
      'Stopwatch', 'Hourglass', 'Schedule', 'Event', 'Reminder', 'Snooze', 'Recurring', 'Time zone', 'Deadline', 'Agenda',
      'Today', 'Countdown',
    ],
  },
  {
    id: 'travel',
    name: 'Travel and places',
    blurb: 'Maps, transport, stays and places.',
    names: [
      'Map', 'Map pin add', 'Route', 'Directions', 'Car', 'Bus', 'Train', 'Tram', 'Bike', 'Walk', 'Plane', 'Plane takeoff',
      'Plane landing', 'Ship', 'Taxi', 'Fuel', 'Parking', 'Charging station', 'Hotel', 'Bed', 'Luggage', 'Passport',
      'Ticket', 'Tent', 'Building', 'Hospital', 'School', 'Restaurant', 'Cafe', 'Landmark', 'Flag', 'Earth',
    ],
  },
  {
    id: 'health',
    name: 'Health and fitness',
    blurb: 'Activity, care and wellbeing.',
    names: [
      'Heart pulse', 'Heart rate', 'Steps', 'Run', 'Dumbbell', 'Yoga', 'Swim', 'Cycling', 'Stretch', 'Calories', 'Water glass',
      'Sleep', 'Meditation', 'Weight', 'Pill', 'Capsule', 'Syringe', 'Stethoscope', 'First aid', 'Bandage', 'Tooth',
      'Eye care', 'Brain', 'Lungs', 'Medical cross', 'Temperature', 'Apple fruit', 'Mood',
    ],
  },
  {
    id: 'food',
    name: 'Food and drink',
    blurb: 'Menus, cooking and ordering.',
    names: [
      'Utensils', 'Chef hat', 'Cooking pot', 'Pan', 'Oven', 'Recipe', 'Pizza', 'Burger', 'Salad', 'Soup', 'Noodles', 'Sushi',
      'Bread', 'Croissant', 'Cake', 'Cookie', 'Ice cream', 'Coffee', 'Tea', 'Wine', 'Beer', 'Cocktail', 'Bottle', 'Carrot',
      'Cheese', 'Egg', 'Fish', 'Vegan', 'Takeaway', 'Food delivery',
    ],
  },
  {
    id: 'security',
    name: 'Security and privacy',
    blurb: 'Accounts, access and protection.',
    names: [
      'Shield', 'Shield check', 'Shield alert', 'Shield off', 'Key', 'Key round', 'Fingerprint', 'Face ID', 'Password', 'Two factor',
      'Lock keyhole', 'Safe', 'Scan face', 'Incognito', 'Privacy', 'Permission', 'Access granted', 'Access denied', 'Login key',
      'Audit', 'Firewall', 'Virus', 'Spam', 'Block', 'Report flag',
    ],
  },
  {
    id: 'home',
    name: 'Home and smart home',
    blurb: 'Rooms, appliances and controls.',
    names: [
      'House', 'Door', 'Door open', 'Window', 'Garage', 'Sofa', 'Lamp', 'Light bulb', 'Light off', 'Fan', 'Air conditioner',
      'Heater', 'Thermostat', 'Washing machine', 'Fridge', 'Microwave', 'Dishwasher', 'Vacuum', 'Shower', 'Bath', 'Plant',
      'Doorbell', 'Security camera', 'Smart speaker', 'Socket', 'Solar panel', 'Water tap', 'Key fob',
    ],
  },
  {
    id: 'work',
    name: 'Work and learning',
    blurb: 'Projects, tasks, school and office.',
    names: [
      'Briefcase', 'Task', 'Task done', 'To do list', 'Kanban', 'Project', 'Sprint', 'Inbox zero', 'Meeting', 'Presentation',
      'Whiteboard', 'Graduation cap', 'Book open', 'Library', 'Backpack', 'Certificate', 'Lightbulb idea', 'Puzzle', 'Rocket',
      'Flag goal', 'Pin', 'Thumbtack', 'Stamp', 'Signature', 'Contract', 'Handshake deal', 'Org chart', 'Workflow',
    ],
  },
  {
    id: 'status',
    name: 'Status and feedback',
    blurb: 'States, alerts, badges and progress.',
    names: [
      'Success', 'Check circle', 'X circle', 'Alert circle', 'Alert triangle', 'Info circle', 'Help circle', 'Loading', 'Spinner',
      'Progress', 'Pending', 'Paused', 'Offline', 'Online', 'Sync', 'Sync off', 'Cloud off', 'Wifi off', 'Battery charging',
      'New badge', 'Dot', 'Sparkles', 'Fire streak', 'Ban', 'Not allowed', 'Question',
    ],
  },
]

/** The names of the picked sets, in order, each once (ignoring case). */
export function starterNames(ids: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const set of STARTER_SETS) {
    if (!ids.includes(set.id)) continue
    for (const n of set.names) {
      const k = n.toLowerCase()
      if (seen.has(k)) continue
      seen.add(k)
      out.push(n)
    }
  }
  return out
}

/** Names to draw: the ones ticked plus your own, without any the library already has. */
export function namesToDraw(ticked: string[], own: string[], existing: string[]): string[] {
  const have = new Set(existing.map((n) => n.trim().toLowerCase()))
  const out: string[] = []
  for (const n of [...ticked, ...own]) {
    const k = n.trim().toLowerCase()
    if (!k || have.has(k)) continue
    have.add(k)
    out.push(n.trim())
  }
  return out
}

/** Words in a library's description that point to a set. */
const HINTS: Record<string, string[]> = {
  navigation: ['map', 'maps', 'navigation', 'layout', 'travel'],
  media: ['music', 'video', 'videos', 'player', 'podcast', 'podcasts', 'stream', 'streaming', 'audio', 'sound', 'movie', 'movies', 'radio'],
  files: ['file', 'files', 'document', 'documents', 'docs', 'storage', 'drive', 'pdf', 'cloud', 'notes'],
  commerce: ['shop', 'store', 'shopping', 'ecommerce', 'commerce', 'cart', 'checkout', 'payment', 'payments', 'money', 'budget', 'budgeting', 'finance', 'bank', 'banking', 'invoice', 'invoices', 'sell', 'retail'],
  people: ['social', 'community', 'team', 'teams', 'profile', 'profiles', 'friends', 'followers', 'members', 'dating', 'hr'],
  communication: ['chat', 'message', 'messages', 'messaging', 'call', 'calls', 'email', 'mail', 'inbox', 'support', 'notifications'],
  devices: ['developer', 'developers', 'devops', 'hardware', 'iot', 'server', 'servers', 'terminal', 'code', 'admin', 'smart home'],
  editing: ['editor', 'writing', 'text', 'design', 'drawing', 'blog', 'cms', 'notes', 'docs'],
  charts: ['dashboard', 'dashboards', 'analytics', 'data', 'metrics', 'report', 'reports', 'reporting', 'chart', 'charts', 'crm', 'finance', 'budget', 'budgeting', 'stats', 'fitness'],
  time: ['calendar', 'schedule', 'scheduling', 'booking', 'bookings', 'appointments', 'reminders', 'planner', 'events', 'time', 'timer'],
  travel: ['travel', 'trip', 'trips', 'map', 'maps', 'transport', 'transit', 'hotel', 'hotels', 'booking', 'flights', 'rideshare', 'delivery'],
  health: ['health', 'fitness', 'workout', 'workouts', 'gym', 'medical', 'clinic', 'wellness', 'sleep', 'running', 'nutrition'],
  food: ['food', 'recipe', 'recipes', 'restaurant', 'restaurants', 'cooking', 'menu', 'delivery', 'grocery', 'groceries', 'cafe'],
  security: ['security', 'privacy', 'password', 'passwords', 'auth', 'login', 'vpn', 'admin', 'bank', 'banking'],
  home: ['home', 'smart home', 'iot', 'house', 'rental', 'rentals', 'real estate', 'property'],
  work: ['work', 'project', 'projects', 'tasks', 'todo', 'productivity', 'school', 'education', 'learning', 'course', 'courses', 'crm', 'office'],
  status: ['dashboard', 'admin', 'status', 'monitoring'],
  weather: ['weather', 'forecast', 'outdoor', 'outdoors', 'garden', 'gardening', 'nature', 'farm', 'farming', 'hiking'],
}

/**
 * The sets a library's own words point to, like "a budgeting app" to Shopping and money and
 * Charts and data. Essentials comes first while the library is small.
 */
export function suggestSets(text: string, iconCount = 0): string[] {
  const words = ` ${text.toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `
  const out = iconCount < 20 ? ['essentials'] : []
  for (const set of STARTER_SETS) {
    const hints = HINTS[set.id] ?? []
    if (hints.some((h) => words.includes(` ${h} `))) out.push(set.id)
  }
  return out
}

/** Icons that usually come in twos or threes. */
const FAMILIES: string[][] = [
  ['Play', 'Pause', 'Stop'], ['Lock', 'Unlock'], ['Eye', 'Eye off'], ['Volume', 'Volume off'], ['Microphone', 'Microphone off'],
  ['Video', 'Video off'], ['Bell', 'Bell off'], ['Phone', 'Phone off'], ['Undo', 'Redo'], ['Log in', 'Log out'], ['Sun', 'Moon'],
  ['Add', 'Remove'], ['Upload', 'Download'], ['Cloud upload', 'Cloud download'], ['Thumbs up', 'Thumbs down'], ['Zoom in', 'Zoom out'],
  ['Trending up', 'Trending down'], ['Rotate left', 'Rotate right'], ['Skip forward', 'Skip back'], ['Rewind', 'Fast forward'],
  ['Arrow left', 'Arrow right', 'Arrow up', 'Arrow down'], ['Chevron left', 'Chevron right', 'Chevron up', 'Chevron down'],
  ['Chevrons left', 'Chevrons right'], ['Align left', 'Align center', 'Align right'], ['Battery', 'Battery low'],
  ['User', 'User add', 'User remove'], ['Folder', 'Folder open'], ['File', 'File add'], ['Expand', 'Collapse'], ['Maximize', 'Minimize'],
  ['Bold', 'Italic', 'Underline'], ['Heart', 'Heart filled'], ['Star', 'Star filled'], ['Bookmark', 'Bookmark filled'],
  ['More horizontal', 'More vertical'], ['Mobile', 'Tablet', 'Laptop'], ['Reply', 'Forward'],
]

/**
 * Gaps in a library: icons that usually come with one it already has, like Pause when it has
 * Play. Each comes with the icon that suggests it.
 */
export function missingPartners(existing: string[]): { name: string; because: string }[] {
  const have = new Map(existing.map((n) => [n.trim().toLowerCase(), n.trim()]))
  const out: { name: string; because: string }[] = []
  const seen = new Set<string>()
  for (const family of FAMILIES) {
    const got = family.find((n) => have.has(n.toLowerCase()))
    if (!got) continue
    for (const n of family) {
      const k = n.toLowerCase()
      if (have.has(k) || seen.has(k)) continue
      seen.add(k)
      out.push({ name: n, because: have.get(got.toLowerCase())! })
    }
  }
  return out
}

/** Handing names from "Build library" to the library it opens. */
export const STARTER_KEY = 'icon-legend.starter-names'
