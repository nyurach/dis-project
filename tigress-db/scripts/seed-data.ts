
export const COUNTRIES: Record<string, [string, string, string[], string[]]> = {
  FI: ['Europe/Helsinki', 'fi', ['Aino', 'Eero', 'Helmi', 'Juho', 'Linnea', 'Onni'], ['Virtanen', 'Korhonen', 'Mäkinen', 'Nieminen']],
  DE: ['Europe/Berlin', 'de', ['Lena', 'Jonas', 'Mia', 'Felix', 'Hannah', 'Paul'], ['Müller', 'Schmidt', 'Weber', 'Wagner']],
  FR: ['Europe/Paris', 'fr', ['Chloé', 'Louis', 'Inès', 'Hugo', 'Léa', 'Jules'], ['Martin', 'Bernard', 'Dubois', 'Moreau']],
  ES: ['Europe/Madrid', 'es', ['Lucía', 'Mateo', 'Sofía', 'Pablo', 'Martina', 'Hugo'], ['García', 'López', 'Sánchez', 'Romero']],
  UA: ['Europe/Kyiv', 'uk', ['Olena', 'Taras', 'Iryna', 'Andrii', 'Sofiia', 'Dmytro'], ['Shevchenko', 'Kovalenko', 'Bondarenko', 'Tkachenko']],
  AF: ['Asia/Kabul', 'fa', ['Mariam', 'Ahmad', 'Zahra', 'Farid', 'Laila', 'Nadia'], ['Ahmadi', 'Rahimi', 'Hakimi', 'Karimi']],
  IN: ['Asia/Kolkata', 'hi', ['Priya', 'Arjun', 'Ananya', 'Rohan', 'Kavya', 'Vikram'], ['Sharma', 'Patel', 'Iyer', 'Reddy']],
  PK: ['Asia/Karachi', 'ur', ['Ayesha', 'Bilal', 'Fatima', 'Hamza', 'Sana', 'Usman'], ['Khan', 'Malik', 'Qureshi', 'Siddiqui']],
  BD: ['Asia/Dhaka', 'bn', ['Nusrat', 'Rahim', 'Tahmina', 'Sakib', 'Mim', 'Arif'], ['Hossain', 'Rahman', 'Islam', 'Akter']],
  IQ: ['Asia/Baghdad', 'ar', ['Noor', 'Ali', 'Zainab', 'Mustafa', 'Huda', 'Omar'], ['Al-Jabouri', 'Hassan', 'Kadhim', 'Saleh']],
  SY: ['Asia/Damascus', 'ar', ['Lina', 'Yusuf', 'Rania', 'Khaled', 'Dima', 'Sami'], ['Haddad', 'Khoury', 'Nasser', 'Darwish']],
  LB: ['Asia/Beirut', 'ar', ['Maya', 'Karim', 'Nour', 'Elie', 'Yara', 'Rami'], ['Haddad', 'Saad', 'Aoun', 'Fares']],
  JO: ['Asia/Amman', 'ar', ['Rana', 'Tariq', 'Salma', 'Faisal', 'Hala', 'Zaid'], ['Odeh', 'Masri', 'Qasem', 'Abbadi']],
};

export type Topic = [title: string, keyPoints: string[]];

export const SUBJECTS: Record<string, Topic[]> = {
  Mathematics: [
    ['Fractions and decimals', ['numerator', 'denominator', 'decimal']],
    ['Percentages', ['hundred', 'percent', 'ratio']],
    ['Linear equations', ['variable', 'equation', 'solve']],
    ['Area and perimeter', ['area', 'perimeter', 'length']],
    ['Angles and triangles', ['angle', '180', 'triangle']],
    ['Statistics: mean and median', ['mean', 'median', 'average']],
  ],
  Science: [
    ['Photosynthesis', ['sunlight', 'water', 'carbon dioxide', 'oxygen']],
    ['States of matter', ['solid', 'liquid', 'gas']],
    ['The water cycle', ['evaporation', 'condensation', 'precipitation']],
    ['Forces and motion', ['force', 'gravity', 'friction']],
    ['Electric circuits', ['current', 'voltage', 'circuit']],
    ['The human body', ['heart', 'lungs', 'blood']],
  ],
  English: [
    ['Nouns and verbs', ['noun', 'verb', 'sentence']],
    ['Past tense', ['past', 'yesterday', 'irregular']],
    ['Writing a paragraph', ['topic sentence', 'detail', 'conclusion']],
    ['Reading comprehension', ['main idea', 'detail', 'author']],
    ['Asking questions', ['question', 'what', 'why']],
    ['Describing people', ['adjective', 'tall', 'kind']],
  ],
  History: [
    ['Ancient Mesopotamia', ['tigris', 'euphrates', 'writing']],
    ['The Silk Road', ['trade', 'china', 'silk']],
    ['The Islamic Golden Age', ['science', 'baghdad', 'translation']],
    ['The Renaissance', ['art', 'italy', 'printing']],
    ['The Industrial Revolution', ['factory', 'steam', 'machine']],
    ['Human rights', ['equality', 'freedom', 'education']],
  ],
  Geography: [
    ['Maps and directions', ['north', 'scale', 'compass']],
    ['Climate zones', ['tropical', 'temperate', 'polar']],
    ['Rivers and mountains', ['river', 'mountain', 'valley']],
    ['Population', ['city', 'village', 'migration']],
    ['Natural resources', ['water', 'oil', 'renewable']],
    ['Continents and oceans', ['asia', 'europe', 'ocean']],
  ],
  'Computer Science': [
    ['What is an algorithm', ['steps', 'order', 'instruction']],
    ['Binary numbers', ['binary', 'bit', 'zero']],
    ['Loops', ['repeat', 'loop', 'condition']],
    ['Using the internet safely', ['password', 'privacy', 'personal']],
    ['Data and databases', ['data', 'table', 'record']],
    ['Networks', ['network', 'computer', 'connection']],
  ],
};

export const GRADES = [5, 6, 7, 8, 9];

export const FILLER = [
  'In this lesson I learned something new.',
  'I think this topic is important for everyday life.',
  'My example is from my own village.',
  'I am not completely sure, but I tried my best.',
  'The teacher explained it in the video.',
  'I read the notes twice before answering.',
];

export const TEACHER_FEEDBACK = [
  'Good work, your explanation is clear.',
  'Nice effort. Add one more example next time.',
  'Well structured answer. Check your spelling.',
  'You understood the main idea. Please explain the steps in more detail.',
  'Excellent, you used the key terms correctly.',
  'Please re-read the lesson notes and try to be more precise.',
];
