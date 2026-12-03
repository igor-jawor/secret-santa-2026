window.SS_CONFIG = {
  // Paste the Apps Script web app URL here (ends with /exec). See README.md.
  BACKEND_URL: 'https://script.google.com/macros/s/AKfycby7ymNZ_zGcEz32CGmSiKNE4FVstVDxO7OKro9qVbdD1e00Zvvsq_ZF7NJ0vyi1uKwv0A/exec',
  SITE_NAME: 'Secret Santa',
  // Edit freely; keep each id short, unique, and letters/digits/underscore only.
  QUESTIONS: [
    { id: 'q1', label: 'Any allergies or dietary requirements?', placeholder: 'e.g. nut allergy, vegetarian, no alcohol' },
    { id: 'q2', label: 'What are your hobbies and interests?', placeholder: 'e.g. hiking, board games, baking' },
    { id: 'q3', label: 'Favourite things (colours, brands, shops, sweets, drinks)?', placeholder: 'e.g. green, Lego, dark chocolate' },
    { id: 'q4', label: 'Anything you definitely do NOT want?', placeholder: 'e.g. socks, scented candles' },
    { id: 'q5', label: 'Anything else your Santa should know?', placeholder: 'e.g. sizes, a gift you almost bought yourself', optional: true }
  ]
};
