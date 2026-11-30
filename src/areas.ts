import type { HassEntities, HassEntity } from 'home-assistant-js-websocket';
import { ha, type HaLink } from './ha';
import type { DeviceConfig, RoomConfig, RoomIcon } from './config';
import type { DeviceType, Zone } from './types';
import { roomsFrom, setAreaRooms, shortName, zoneFrom } from './home-data';
import {
  AreaSchema, attributes, decodeList, DeviceRegistrySchema, EntityDisplaySchema, FloorSchema,
  LightGroupAttributes, SensorAttributes, type Area, type EntityDisplay, type Floor,
} from './ha-data';

// Rooms built from Home Assistant's Areas, for a calm-tv.json without "rooms": one room per Area,
// in floor order, holding what's useful from the couch. Home Assistant's own setup decides:
// a device is in the room its Area says, and something is left out by turning its entity's
// "Visible" off in Home Assistant, or giving the entity or its device the label "Hide in Calm TV".
//
// For controls, only a device's *main* entity counts (Home Assistant gives it no name of its own): a
// lamp's light, not its "Segment 3" or "Music mode"; a plug's switch, not a vacuum dock's "Dust
// emptying". Open/closed sensors are usually a named part of something else (a garage door opener's
// "Door", a lock's "Door"), so they count by their kind alone; so do scenes.

/** Home Assistant's id for a label named "Hide in Calm TV". */
export const HIDE_LABEL = 'hide_in_calm_tv';

/** The groups in a room, in this order, and their titles. */
const GROUPS: { type: DeviceType | 'scenes'; title: string }[] = [
  { type: 'light', title: 'Lights' },
  { type: 'scenes', title: 'Scenes' },
  { type: 'switch', title: 'Plugs' },
  { type: 'fan', title: 'Fans' },
  { type: 'cover', title: 'Curtains & blinds' },
  { type: 'climate', title: 'Climate' },
  { type: 'sensor', title: 'Doors & windows' },
  { type: 'lock', title: 'Locks' },
  { type: 'camera', title: 'Cameras' },
];

/** Covers that are doors: a room panel moves a cover on one press, so these stay out (see the ★ panel's `control`). */
const DOOR_COVERS = ['garage', 'gate', 'door'];

/** A ceiling light, by its name or entity id ("Deckenlicht", "Decke Büro", "Ceiling light"). */
const CEILING = /decke|ceiling/i;

/** A room's climate sensors (best first), shown under its name in the room panel. */
type Readings = { temperature?: string[]; humidity?: string[]; co2?: string[] };

/** Sensors that measure a machine, not the room: a computer's GPU or CPU. */
const NOT_THE_ROOM = /\b(gpu|cpu)\b|gpu-|cpu-|prozessor|grafikkarte/i;

/** Sensor device classes that count as a room's readings. */
const READING_CLASSES: Record<string, keyof Readings | undefined> = {
  temperature: 'temperature',
  humidity: 'humidity',
  carbon_dioxide: 'co2',
};

/** Household machines whose door sensors aren't doors of the house. */
const APPLIANCE = /trockner|wasch|sp[üu]l|geschirr|k[üu]hl|gefrier|ofen|herd|mikrowelle|dryer|washer|washing|dishwasher|fridge|freezer|oven|microwave/i;

/** Open/closed sensors shown in a room. */
const OPENINGS = ['door', 'garage_door', 'window', 'opening'];

/** The icon for a room, from its Area's icon or name. */
function iconFor(area: Area): RoomIcon {
  const s = `${area.icon ?? ''} ${area.name}`.toLowerCase();

  if (/sofa|couch|living|lounge|family|television|tv\b/.test(s)) return 'couch';
  if (/kitchen|dining|stove|food|silverware|pantry/.test(s)) return 'cutlery';
  if (/office|desk|study|monitor|laptop|library/.test(s)) return 'desk';
  if (/bed|nursery|guest|sleep/.test(s)) return 'bed';
  if (/hall|stair|landing|entry|foyer/.test(s)) return 'stairs';

  return 'house';
}

/** "master bedroom" → "Master bedroom". */
const capFirst = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** What a main entity is in a room, if anything. */
function kind(e: EntityDisplay, s: HassEntity | undefined): DeviceType | 'scenes' | 'lightgroup' | null {
  const domain = e.ei.split('.')[0];
  const deviceClass = s ? attributes(s, SensorAttributes).device_class : undefined;

  switch (domain) {
    case 'light': {
      // A group (Hue room, HA light group) repeats its lamps: the lamps are listed one by one, and
      // the group comes first as one row that switches and dims them all together.
      const g = s ? attributes(s, LightGroupAttributes) : undefined;

      return g?.entity_id?.length || g?.is_hue_group ? 'lightgroup' : 'light';
    }

    case 'switch': return 'switch';
    case 'fan': return 'fan';
    case 'cover': return deviceClass && DOOR_COVERS.includes(deviceClass) ? null : 'cover';
    case 'climate': return 'climate';
    // A dryer's, washing machine's or dishwasher's door isn't a door of the house: left out.
    case 'binary_sensor':
      return deviceClass && OPENINGS.includes(deviceClass) && !APPLIANCE.test(`${e.ei} ${String(s?.attributes.friendly_name ?? '')}`)
        ? 'sensor' : null;
    case 'lock': return 'lock';
    case 'camera': return 'camera';
    case 'scene': return 'scenes';
    default: return null;
  }
}

/**
 * A light group's lamps among the room's lamps: by entity id (HA light groups), by name (Hue lists
 * its lamps' names), or, when the group says neither, every lamp in the room (a Hue room holds them all).
 */
function groupMembers(s: HassEntity | undefined, lamps: DeviceConfig[]): string[] {
  const g = s ? attributes(s, LightGroupAttributes) : undefined;

  if (g?.entity_id?.length) return lamps.filter((d) => g.entity_id?.includes(d.entity)).map((d) => d.entity);

  if (g?.lights?.length) {
    const names = new Set(g.lights.map((n) => n.toLowerCase()));
    const found = lamps.filter((d) => names.has((d.name ?? '').toLowerCase()) || [...names].some((n) => (d.name ?? '').toLowerCase().endsWith(n)));

    if (found.length) return found.map((d) => d.entity);
  }

  return lamps.map((d) => d.entity);
}

/** One message to Home Assistant (a refusal rejects). */
async function ask(link: HaLink, type: string): Promise<unknown> {
  return link.sendMessagePromise<unknown>({ type });
}

/** The rooms built from Areas, ready to show. */
export async function roomsFromAreas(link: HaLink, ents: HassEntities): Promise<Zone[]> {
  return (await areaRooms(link, ents)).map(zoneFrom);
}

/**
 * The rooms, one per Area that has anything to show, written as calm-tv.json would write them (so
 * the setup page can turn them into your own list). Throws when Home Assistant won't give the
 * lists (the caller says so on the Smart Home screen).
 */
export async function areaRooms(link: HaLink, ents: HassEntities): Promise<RoomConfig[]> {
  const [areasRaw, floorsRaw, devicesRaw, displayRaw] = await Promise.all([
    ask(link, 'config/area_registry/list'),
    // Older Home Assistant has no floors: then areas keep their own order.
    ask(link, 'config/floor_registry/list').catch(() => []),
    ask(link, 'config/device_registry/list'),
    ask(link, 'config/entity_registry/list_for_display'),
  ]);
  const areas = decodeList(areasRaw, AreaSchema);
  const floors = decodeList(floorsRaw, FloorSchema);
  const devices = new Map(decodeList(devicesRaw, DeviceRegistrySchema).map((d) => [d.id, d]));
  const listed = displayRaw && typeof displayRaw === 'object' && 'entities' in displayRaw ? displayRaw.entities : [];
  const entities = decodeList(listed, EntityDisplaySchema);

  // What each Area holds, by kind.
  const byArea = new Map<string, Map<DeviceType | 'scenes' | 'lightgroup', string[]>>();

  // Each Area's climate sensors, for the line under the room's name (picked in readingsFor).
  const readingCandidates = new Map<string, { key: keyof Readings; id: string; device?: string }[]>();
  const noteReading = (area: string, id: string, s: HassEntity | undefined, device?: string) => {
    if (!id.startsWith('sensor.') || !s) return;

    if (NOT_THE_ROOM.test(`${id} ${String(s.attributes.friendly_name ?? '')}`)) return;
    const key = READING_CLASSES[attributes(s, SensorAttributes).device_class ?? ''];

    if (!key) return;
    readingCandidates.set(area, [...(readingCandidates.get(area) ?? []), { key, id, device }]);
  };
  const readings = new Map<string, Readings>();

  for (const e of entities) {
    const device = e.di ? devices.get(e.di) : undefined;

    if (e.hb || e.ec !== undefined || device?.disabled_by) continue;

    if (e.lb.includes(HIDE_LABEL) || device?.labels.includes(HIDE_LABEL)) continue;

    const area = e.ai ?? device?.area_id;

    if (!area) continue;
    noteReading(area, e.ei, ents[e.ei], e.di ?? undefined);
    const k = kind(e, ents[e.ei]);

    if (!k) continue;

    // Controls: a device's main entity only (it has no name of its own).
    // (Light groups too: an HA light group helper has a name of its own and no device.) A plug or a
    // fan with no device at all (a helper, a template switch: "Steckdose Schlafzimmer") is the thing
    // itself, so it counts whatever its name. Not other kinds: a device-less thermostat is usually a
    // room controller on top of the real one (RoomMind), which would show the heating twice.
    const standalone = !e.di && (k === 'switch' || k === 'fan');

    if (e.en && !standalone && k !== 'sensor' && k !== 'scenes' && k !== 'lightgroup') continue;
    const kinds = byArea.get(area) ?? new Map<DeviceType | 'scenes' | 'lightgroup', string[]>();
    kinds.set(k, [...(kinds.get(k) ?? []), e.ei]);
    byArea.set(area, kinds);
  }

  const floorName = new Map(floors.map((f) => [f.floor_id, f.name]));

  // A room's readings, best first: its air sensors (a device that also measures humidity or CO₂)
  // before the rest (a thermostat, a smart speaker). The panel shows the first that has a value
  // right now, so an air sensor that's offline gives way to the next.
  readingCandidates.forEach((list, area) => {
    const airDevices = new Set(list.filter((c) => c.key !== 'temperature' && c.device).map((c) => c.device));
    const ranked = (key: keyof Readings) => {
      const of = list.filter((c) => c.key === key);
      const air = of.filter((c) => c.device && airDevices.has(c.device));

      return [...air, ...of.filter((c) => !air.includes(c))].map((c) => c.id);
    };
    const r: Readings = {};
    (['temperature', 'humidity', 'co2'] as const).forEach((key) => {
      const ids = ranked(key);

      if (ids.length) r[key] = ids;
    });
    readings.set(area, r);
  });

  return sortAreas(areas, floors).flatMap((area) => {
    const kinds = byArea.get(area.area_id);
    const sensors = readings.get(area.area_id);

    if (!kinds && !sensors) return [];
    const room = capFirst(area.name);
    const byName = (a: DeviceConfig, b: DeviceConfig) => (a.name ?? '').localeCompare(b.name ?? '');
    const groups = GROUPS.flatMap(({ type, title }) => {
      const ids = kinds?.get(type) ?? [];
      const groupIds = type === 'light' ? kinds?.get('lightgroup') ?? [] : [];

      if (!ids.length && !groupIds.length) return [];

      if (type === 'scenes') {
        const scenes = ids.map((id) => ({ id, name: shortName(ents[id], id, room) })).sort((a, b) => a.name.localeCompare(b.name));

        return [{
          title,
          devices: [{ type: 'scene' as const, entity: `scenes.${area.area_id}`, name: 'Scene', scenes: scenes.map((x) => x.id) }],
        }];
      }

      const devices = ids.map((id): DeviceConfig => ({ type, entity: id, name: shortName(ents[id], id, room) })).sort(byName);

      // Lights: the ceiling light first, then the room's light groups (a Hue room: one row that
      // switches and dims all its lamps; a long press lists them), then lamps in no group.
      // A group's lamps aren't listed in the column: they go in a hidden group, kept live (so the
      // room still counts them as lights on) and listed by the long press.
      if (type === 'light') {
        const ceiling = devices.filter((d) => CEILING.test(`${d.name ?? ''} ${d.entity}`));
        const lamps = devices.filter((d) => !ceiling.includes(d));
        const one = groupIds.length === 1;
        const lightGroups = groupIds.map((id): DeviceConfig => ({
          type: 'light', entity: id, group: true,
          name: one ? 'Hue lights' : `Hue lights · ${shortName(ents[id], id, room)}`,
          members: groupMembers(ents[id], devices),
        }));
        const inGroup = new Set(lightGroups.flatMap((g) => g.members ?? []));
        const loose = lamps.filter((d) => !inGroup.has(d.entity));
        const hidden = lamps.filter((d) => inGroup.has(d.entity));

        return [
          { title, devices: [...ceiling, ...lightGroups, ...loose] },
          ...(hidden.length ? [{ title: 'Hue lamps', devices: hidden, hidden: true }] : []),
        ];
      }

      return [{ title, devices }];
    });
    const locks = groups.flatMap((g) => g.devices).filter((d) => d.type === 'lock').map((d) => d.entity);

    const floor = area.floor_id ? floorName.get(area.floor_id) : undefined;

    return [{
      name: room, icon: iconFor(area), ...(floor ? { floor } : {}), ...(sensors ? { readings: sensors } : {}),
      ...(locks.length ? { locks } : {}), groups,
    }];
  });
}

/**
 * Areas by floor, top floor first (attic down to cellar, as a house is read: the room bar runs
 * from the top of the house to the bottom), areas without a floor last; each floor's areas in Home
 * Assistant's order.
 */
function sortAreas(areas: Area[], floors: Floor[]): Area[] {
  const rank = new Map(floors.map((f, i) => [f.floor_id, [typeof f.level === 'number' ? -f.level : 1e6, i]]));
  const key = (a: Area) => (a.floor_id ? rank.get(a.floor_id) : undefined) ?? [2e6, 0];

  return areas
    .map((a, i) => ({ a, i }))
    .sort((x, y) => {
      const [lx, ix] = key(x.a);
      const [ly, iy] = key(y.a);

      return lx - ly || ix - iy || x.i - y.i;
    })
    .map((x) => x.a);
}

/**
 * Without "rooms" in calm-tv.json: builds the rooms from Areas once connected (and the states are
 * in, for names and device classes), and again after each reconnect, so a device moved to another
 * Area in Home Assistant moves here too. Screens follow with onZonesChange (home-data.ts).
 */
export function watchAreaRooms(): void {
  if (roomsFrom !== 'areas') return;
  let waiting: HaLink | null = null;
  /** The rooms last shown, as written; a reconnect that finds the same rooms changes nothing. */
  let shown = '';
  const build = (link: HaLink) => {
    areaRooms(link, ha.entities)
      .then((rooms) => {
        // Only when they really changed: rebuilding closes an open room panel (app.ts), and a weak
        // TV (a Fire TV stick) can drop and re-open the connection while you're setting a thermostat.
        const written = JSON.stringify(rooms);

        if (written === shown) return;
        shown = written;
        setAreaRooms(rooms.map(zoneFrom));
      })
      .catch((e: unknown) => {
        console.warn('Rooms from Areas', e);
        shown = '';
        setAreaRooms([], 'Home Assistant didn’t share its areas with this user');
      });
  };

  ha.onConnected((link) => {
    if (Object.keys(ha.entities).length) build(link);
    else waiting = link;
  });
  ha.onEntities(() => {
    if (!waiting || !Object.keys(ha.entities).length) return;
    const link = waiting;
    waiting = null;
    build(link);
  });
}
