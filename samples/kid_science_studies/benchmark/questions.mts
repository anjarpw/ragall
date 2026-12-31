/**
 * The questions of the benchmark, with the lessons that should be found.
 *
 * The expected lessons were chosen by reading the lessons, before any search was run on these questions. Do not change
 * them to suit a result: add a question instead.
 */
export type QuestionType =
    | "simple"     // uses the lesson's own words
    | "paraphrase" // uses a child's words instead of the lesson's
    | "several"    // needs more than one lesson
    | "limited"    // asks for one level or topic, where another lesson would answer it as well
    | "no answer"  // is not in the lessons

export type Question = {
    id: string
    type: QuestionType
    question: string
    expected: string[] // all of them are needed. Empty for "no answer"
    limit?: { key: "level" | "topic", value: string } // what the question says in words
}

const simple = (id: string, question: string, ...expected: string[]): Question => ({ id, type: "simple", question, expected })
const paraphrase = (id: string, question: string, ...expected: string[]): Question => ({ id, type: "paraphrase", question, expected })
const several = (id: string, question: string, ...expected: string[]): Question => ({ id, type: "several", question, expected })
const limited = (id: string, key: "level" | "topic", value: string, question: string, ...expected: string[]): Question =>
    ({ id, type: "limited", question, expected, limit: { key, value } })
const noAnswer = (id: string, question: string): Question => ({ id, type: "no answer", question, expected: [] })

export const QUESTIONS: Question[] = [
    simple("s01", "What does a fish use its swim bladder for?", "animal-fish"),
    simple("s02", "Which planet has the Great Red Spot?", "jupiter-saturn"),
    simple("s03", "What do the stomata of a leaf do?", "photosynthesis-carbon-dioxide-stomata"),
    simple("s04", "What is the Wallace Line?", "biodiversity-indonesia"),
    simple("s05", "How do vaccines work?", "vaccines"),
    simple("s06", "How do igneous, sedimentary and metamorphic rocks form?", "rocks-three-types"),
    simple("s07", "What is the Ring of Fire?", "ring-of-fire"),
    simple("s08", "What does an anemometer measure?", "weather-wind"),
    simple("s09", "What is a keystone species?", "food-chain-balance"),
    simple("s10", "What is an aquifer?", "water-cycle-groundwater"),

    paraphrase("p01", "Why do I need a jab when I am not even sick?", "vaccines"),
    paraphrase("p02", "Why do my ears feel funny when we drive up a mountain?", "atmosphere-air-pressure"),
    paraphrase("p03", "Where does the puddle go when the sun comes out?", "water-cycle-evaporation"),
    paraphrase("p04", "Why does the sea come up the beach and go back again every day?", "moon-phases-tides"),
    paraphrase("p05", "What killed all the T. rexes?", "biodiversity-extinction"),
    paraphrase("p06", "Why do trees turn yellow and red before it gets cold?", "photosynthesis-autumn-leaves"),
    paraphrase("p07", "Why does the ground suddenly shake?", "earthquakes"),
    paraphrase("p08", "Why won't the doctor give me pills for my cold?", "virus-vs-bacteria"),
    paraphrase("p09", "Who cleans up dead leaves in the woods?", "food-chain-decomposers"),
    paraphrase("p10", "Why do I see the flash before I hear the bang in a storm?", "weather-thunderstorm"),

    several("m01", "Why do some birds leave in winter, and what movement of the Earth causes winter?", "animal-birds", "day-night-seasons"),
    several("m02", "What makes the ground shake under the sea, and how does that turn into a giant wave?", "earthquakes", "tsunamis"),
    several("m03", "How do tiny things floating in the sea and trees on land both give us oxygen?", "photosynthesis-ocean-algae", "photosynthesis-oxygen"),
    several("m04", "How is the clownfish's partnership different from the cleaner fish's?", "symbiosis-clownfish-anemone", "symbiosis-cleaner-fish"),
    several("m05", "How do gases from burning fuel warm the planet, and what does warm water do to corals?", "atmosphere-greenhouse-effect", "ecosystem-coral-reef"),
    several("m06", "How do plants drink water, and how do they give it back to the sky?", "photosynthesis-water-roots", "water-cycle-transpiration"),
    several("m07", "Which rock is made from cooled lava, and why do farmers like living near volcanoes?", "rocks-three-types", "volcano-benefits-safety"),
    several("m08", "What is the difference between a hurricane and a tornado?", "weather-tropical-cyclone", "weather-tornado"),
    several("m09", "How does soap keep germs away, and what does my body do if they get in anyway?", "handwashing-and-hygiene", "immune-system"),
    several("m10", "What do bees get from flowers, and what do the bacteria in my gut get from me?", "symbiosis-bees-flowers", "symbiosis-gut-bacteria"),

    limited("l01", "level", "grades 1-3", "Using only lessons for grades 1-3: what is a volcano?", "volcano-what-is"),
    limited("l02", "level", "grades 7-9", "Using only lessons for grades 7-9: where does the energy in a food chain go?", "food-chain-energy-flow"),
    limited("l03", "topic", "Weather", "From the Weather topic only: how do snow and hail form?", "weather-rain-snow-hail"),
    limited("l04", "topic", "Water Cycle", "From the Water Cycle topic only: how do snow and hail form?", "water-cycle-precipitation"),
    limited("l05", "level", "grades 7-9", "Using only lessons for grades 7-9: what is air pressure?", "weather-air-pressure-fronts"),
    limited("l06", "topic", "Symbiosis", "From the Symbiosis topic only: how do bacteria help us?", "symbiosis-gut-bacteria"),
    limited("l07", "topic", "Photosynthesis", "From the Photosynthesis topic only: what makes food in the ocean?", "photosynthesis-ocean-algae"),
    limited("l08", "level", "grades 1-3", "Using only lessons for grades 1-3: how do germs get from one person to another?", "germs-how-they-spread"),

    noAnswer("n01", "How does a car engine work?"),
    noAnswer("n02", "Who won the football World Cup in 2022?"),
    noAnswer("n03", "How long should I bake bread in the oven?"),
    noAnswer("n04", "What is the capital city of Australia?"),
    noAnswer("n05", "How does a computer store a photo?"),
    noAnswer("n06", "How do I learn to play the guitar?"),
    noAnswer("n07", "Why was the Great Wall of China built?"),
    noAnswer("n08", "How do I add two fractions?"),
]
