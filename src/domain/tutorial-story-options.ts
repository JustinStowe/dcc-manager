// Core Rulebook, Chapter 3 Step 9 (Tables 22–24) and Step 10 starting gear examples.
export const PAST_TRAUMAS = [
  'I was abused by someone I trusted.',
  'I was in a terrible accident.',
  'I witnessed a death.',
  'I was betrayed by a family member, friend, or lover.',
  'I was abandoned by one or more parents.',
  'I have a fear of open spaces.',
  'I have a fear of the dark or being alone.',
  'My home burned down.',
  'I was falsely accused of a betrayal or crime.',
  'I was deeply humiliated by a family member, friend, or lover.',
  'I let someone take the blame for something terrible that I did.',
  'I have a fear of heights.',
] as const;

export const LOOSE_ENDS = [
  'I never finished high school or my college degree.',
  'I was about to open a restaurant or other business.',
  'I didn’t finish writing my novel.',
  'A family member, friend, or lover recently died, but I couldn’t say my goodbyes.',
  'I was on the verge of inventing or discovering something.',
  'I made a promise that I might no longer be able to fulfill.',
  'My collection was almost complete.',
  'I was about to perform for the first time when the collapse happened.',
  'I wanted to dump my partner, but…',
  'I was just about to buy or finish renovating my home.',
  'I never sent that letter to a family member, friend, or loved one.',
  'I never got to travel to my dream destination.',
] as const;

export const REGRETS = [
  'I didn’t ask them to marry me.',
  'I turned down the perfect job.',
  'I stayed quiet when I shouldn’t have.',
  'I chose my own safety when I should have leapt into action.',
  'I never said goodbye.',
  'I spent way too much time on something pointless.',
  'I did something illegal, immoral, and probably both.',
  'I lied to avoid an event important to those close to me.',
  'I kept a secret that hurt someone badly.',
  'I didn’t apologize for something terrible that I did.',
  'I abandoned someone when they needed me the most.',
  'I trusted the wrong people.',
] as const;

function kit(clothing: string, weapon: string, item: string, weird: string): string {
  return `Clothing: ${clothing}\nWeapon: ${weapon}\nItem: ${item}\nWeird stuff: ${weird}`;
}

export const STARTING_GEAR_KITS = [
  { label: 'Athlete', value: kit('Jogging attire', 'Barbell (Club)', 'Headphones, music player', 'A 3-pack of condoms') },
  { label: 'Gaming Geek', value: kit('T-shirt, hoodie, and jeans', 'Boffer sword (Longsword, but using d4 base damage dice)', 'Game book or novel', 'A pack of 12 googly eyes and a single Lego minifig') },
  { label: 'Militant', value: kit('Military fatigues', 'Handgun', '2 snack bars', 'A morale patch that reads, “No Plan Survives First Contact”') },
  { label: 'Outdoorsy', value: kit('Apparel appropriate for your location’s climate and an orange safety jacket', 'Bow and arrow', 'Lighter', 'A duck call on a leather cord') },
] as const;

export interface StoryOption { readonly label: string; readonly value: string }
const asOptions = (items: readonly string[]): StoryOption[] => items.map((value, index) => ({ label: `${index + 1}. ${value}`, value }));

export const STORY_FIELDS = [
  { key: 'trauma', label: 'Past trauma', maxLength: 2000, options: asOptions(PAST_TRAUMAS) },
  { key: 'looseEnds', label: 'Loose ends', maxLength: 2000, options: asOptions(LOOSE_ENDS) },
  { key: 'regret', label: 'Regret', maxLength: 2000, options: asOptions(REGRETS) },
  { key: 'gear', label: 'Starting clothing, weapon, useful item, and weird stuff', maxLength: 4000, options: STARTING_GEAR_KITS },
] as const satisfies readonly { key: 'trauma' | 'looseEnds' | 'regret' | 'gear'; label: string; maxLength: number; options: readonly StoryOption[] }[];
