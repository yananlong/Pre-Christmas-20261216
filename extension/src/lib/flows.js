// Hard-coded booking flows for booking.com. The panel asks these questions itself, one at a time, with
// fixed options (the user can also type or say any answer). The answers are folded into a precise task and
// a fixed step plan for the Holo agent, which still asks again at the real forks (which hotel, which fare).
const opt = (...o) => o;

const hotel = {
  questions: [
    { key: "where", question: "Where do you want to stay?", options: opt("London", "Paris", "Rome", "New York") },
    { key: "when", question: "Which dates?", options: opt("This weekend", "Next weekend", "Next week for 3 nights", "Next month for a week") },
    { key: "who", question: "Who is going?", options: opt("1 adult", "2 adults", "2 adults, 2 children", "4 adults, 2 rooms") },
    { key: "budget", question: "What is your budget per night?", options: opt("Under £100", "£100 to £200", "£200 to £350", "No limit") },
    { key: "must", question: "Anything it must have?", options: opt("Free cancellation", "Breakfast included", "Swimming pool", "Nothing in particular") },
    { key: "sort", question: "How should I rank the results?", options: opt("Best reviewed", "Lowest price", "Closest to the centre") },
  ],
  build: (a) => ({
    task: `On booking.com, find a hotel. Destination: ${a.where}. Dates: ${a.when}. Guests: ${a.who}. Budget per night: ${a.budget}. Must have: ${a.must}. Rank by: ${a.sort}. Work through the steps in order. When the results show, read the top 3 or 4 matching properties (name, score, price) and ask me which one to open with ask_choice. Open it, then ask me which room to pick the same way. Stop before entering any personal or payment details.`,
    steps: [
      "Open Stays and type the destination",
      "Pick the check-in and check-out dates",
      "Set guests and rooms",
      "Press Search",
      `Apply filters: ${a.budget}, ${a.must}`,
      `Sort by ${a.sort}`,
      "Ask which property to open",
      "Ask which room, stop before payment",
    ],
  }),
};

const flight = {
  questions: [
    { key: "trip", question: "One-way or return?", options: opt("One-way", "Return") },
    { key: "from", question: "Where are you flying from?", options: opt("London", "Manchester", "Edinburgh", "Dublin") },
    { key: "to", question: "Where to?", options: opt("Paris", "Barcelona", "New York", "Rome") },
    { key: "out", question: "When do you leave?", options: opt("Tomorrow", "Next Friday", "In two weeks", "Next month") },
    { key: "back", question: "When do you come back?", options: opt("2 days later", "A week later", "Two weeks later"), when: (a) => a.trip === "Return" },
    { key: "who", question: "How many travellers?", options: opt("1 adult", "2 adults", "2 adults, 1 child", "4 adults") },
    { key: "cabin", question: "Which cabin?", options: opt("Economy", "Premium economy", "Business") },
    { key: "pref", question: "What matters most?", options: opt("Cheapest", "Fastest", "Direct flights only") },
  ],
  build: (a) => ({
    task: `On booking.com, book a flight (search and choose only). ${a.trip}, from ${a.from} to ${a.to}, leaving ${a.out}${a.trip === "Return" ? `, coming back ${a.back}` : ""}. Travellers: ${a.who}. Cabin: ${a.cabin}. Priority: ${a.pref}. Work through the steps in order. When results show, read the 3 or 4 best flights (airline, times, price) and ask me which one with ask_choice. Then ask me which fare to take the same way. Stop before entering passenger or payment details.`,
    steps: [
      "Open the Flights tab",
      `Set ${a.trip}, ${a.from} to ${a.to}`,
      "Pick the travel dates",
      `Set travellers and ${a.cabin} cabin`,
      "Press Search",
      `Sort by ${a.pref}`,
      "Ask which flight to choose",
      "Ask which fare, stop before details",
    ],
  }),
};

const car = {
  questions: [
    { key: "where", question: "Where do you pick the car up?", options: opt("London Heathrow", "London Gatwick", "Central London", "Paris Charles de Gaulle") },
    { key: "when", question: "Which dates?", options: opt("This weekend", "Next Monday for 3 days", "Next week for a week", "Next month for 2 weeks") },
    { key: "size", question: "What size of car?", options: opt("Small", "Medium", "SUV", "Van or people carrier") },
    { key: "gear", question: "Automatic or manual?", options: opt("Automatic", "Manual", "Either") },
    { key: "age", question: "Driver's age?", options: opt("Under 25", "25 to 65", "Over 65") },
  ],
  build: (a) => ({
    task: `On booking.com, rent a car (search and choose only). Pick-up: ${a.where}. Dates: ${a.when}. Car size: ${a.size}. Gearbox: ${a.gear}. Driver age: ${a.age}. Work through the steps in order. When results show, read the 3 or 4 best offers (car, supplier, price) and ask me which one with ask_choice. Stop before entering driver or payment details.`,
    steps: [
      "Open Car rentals",
      "Type the pick-up location",
      "Pick the dates and times",
      "Set the driver's age",
      "Press Search",
      `Filter: ${a.size}, ${a.gear}`,
      "Ask which offer to choose",
      "Stop before driver details",
    ],
  }),
};

const shop = {
  questions: [
    { key: "what", question: "What do you want to buy?", options: opt("Headphones", "Running shoes", "A phone case", "A birthday gift") },
    { key: "budget", question: "What is your budget?", options: opt("Under £25", "£25 to £75", "£75 to £200", "No limit") },
    { key: "pref", question: "What matters most?", options: opt("Best reviewed", "Lowest price", "Fastest delivery") },
    { key: "end", question: "How far should I go?", options: opt("Add to basket", "Go as far as checkout", "Just show me options") },
  ],
  build: (a) => ({
    task: `On this shop, find: ${a.what}. Budget: ${a.budget}. Priority: ${a.pref}. Work through the steps in order. When results show, read the top 2-4 and ask which one to open. Goal: ${a.end}. If the goal is checkout: add the chosen item to the basket, open the basket, press Checkout / Proceed to checkout (choose guest checkout if offered), and keep going until the page asks for card details or shows a final Place order / Pay button. Never enter card details or passwords and never press the final pay button; tell me what the checkout page shows (items, delivery, total).`,
    steps: [
      "Search for the product",
      `Filter: ${a.budget}`,
      `Sort by ${a.pref}`,
      "Ask which product to open",
      "Pick options and add to basket",
      "Open the basket",
      "Press Checkout and continue to payment",
      "Stop before payment details",
    ],
  }),
};

const youtube = {
  questions: [
    { key: "what", question: "What do you want to watch?", options: opt("Music", "A tutorial", "News", "Something funny") },
    { key: "len", question: "How long?", options: opt("Under 5 minutes", "5 to 20 minutes", "Over 20 minutes", "Any length") },
    { key: "sort", question: "Which should I prefer?", options: opt("Most popular", "Newest", "Best matching") },
    { key: "act", question: "Then what?", options: opt("Just play it", "Read me what it is about", "Show me the top 3 to choose from") },
  ],
  build: (a) => ({
    task: `On YouTube, find: ${a.what}. Length: ${a.len}. Prefer: ${a.sort}. Search, apply the Upload date / Duration / Sort filters as needed, then: ${a.act}. If the choice is "Show me the top 3", read the top three titles and ask which to open.`,
    steps: ["Search for the topic", `Filter length: ${a.len}`, `Sort: ${a.sort}`, "Open a video or ask which", "Play it"],
  }),
};
const reddit = {
  questions: [
    { key: "what", question: "What do you want to find?", options: opt("Advice", "News", "Memes", "Reviews") },
    { key: "where", question: "Where?", options: opt("All of Reddit", "A specific subreddit", "My home feed") },
    { key: "sort", question: "Which posts first?", options: opt("Top this week", "Newest", "Most discussed") },
    { key: "act", question: "Then what?", options: opt("Summarise the best thread", "Read me the top 3", "Just open the best one") },
  ],
  build: (a) => ({
    task: `On Reddit, find: ${a.what}. Where: ${a.where} (ask which subreddit if needed). Sort: ${a.sort}. Then: ${a.act}. Never post, vote or comment without asking me first.`,
    steps: ["Search for the topic", `Sort: ${a.sort}`, "Open the best thread", "Read it and report back"],
  }),
};
const maps = {
  questions: [
    { key: "to", question: "Where do you want to go?", options: opt("Nearest station", "Nearest supermarket", "Nearest pharmacy", "Home") },
    { key: "from", question: "Where from?", options: opt("My location", "Central London", "Heathrow Airport") },
    { key: "mode", question: "How are you travelling?", options: opt("Driving", "Walking", "Public transport", "Cycling") },
    { key: "when", question: "When do you leave?", options: opt("Now", "In an hour", "Tomorrow morning") },
    { key: "pref", question: "What matters most?", options: opt("Fastest", "Shortest", "Avoid tolls and motorways") },
  ],
  build: (a) => ({
    task: `On Google Maps, get directions to: ${a.to}. Start: ${a.from}. Travel by: ${a.mode}. Leave: ${a.when}. Prefer: ${a.pref}. Open Directions, set the start, end and mode, choose the departure time, apply the preference under Options, then read me the best route's time and distance and ask if I want the steps.`,
    steps: ["Open Directions", "Set start and destination", `Pick ${a.mode}`, `Set departure: ${a.when}`, "Apply route options", "Read the best route"],
  }),
};

export const FLOWS = { hotel, flight, car, shop, youtube, reddit, maps };

/** Which flow, if any, an action belongs to: an explicit `flow` key, or (on booking.com) its title. */
export function flowFor(action, url) {
  if (action.flow) return FLOWS[action.flow] || null;
  let host = ""; try { host = new URL(url).hostname; } catch { /* not a URL */ }
  if (/(^|\.)(amazon|ebay|argos|johnlewis|etsy|asos|zalando|walmart|target|bestbuy|currys|tesco|ikea|aliexpress|temu)\./.test(host) && /\b(find|search|buy|shop|product)\b/i.test(`${action.title} ${action.task}`) && !/checkout|basket|cart/i.test(action.title)) return shop;
  if (!/(^|\.)booking\.com$/.test(host)) return null;
  const t = `${action.title} ${action.task}`;
  if (/\bflight|fly\b/i.test(t)) return flight;
  if (/\bcar\b.*\brent|rent.*\bcar|car hire/i.test(t)) return car;
  if (/\bhotel|stay|accommodation/i.test(t) && /\b(find|book|search)/i.test(t)) return hotel;
  return null;
}

/** Sign-in helper used by onboarding. The agent never types secrets; the user does that part. */
export const SIGN_IN = {
  emoji: "🔐", title: "Sign in with Google", detail: "Booking.com",
  task: "Open https://account.booking.com/sign-in. If I am already signed in (my name or a profile menu shows at the top right), say so and finish. Otherwise click the 'Google' sign-in button (if there is no Google button, use Apple or Facebook). When Google opens (a new tab or a popup) and shows an account chooser, ask me which account with ask_choice, using the account names or emails shown, then click it. If it asks for a password, a code or any secret, do not type anything: finish with a short answer asking me to complete that step myself. When I am signed in, finish.",
  steps: ["Open the Booking.com sign-in page", "Click Continue with Google", "Ask which Google account", "Hand over for any password"],
};
