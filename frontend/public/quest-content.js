// Original sample practice packs; not a claim of any board's official syllabus.
// Each unit has four tasks per level. Correct answers are included for offline
// practice only. A production question pack must keep these on the server.
window.QUEST_PACKS = [
  {
    id: "geometry", title: "Geometry & measurement", subject: "Mathematics", grade: "Classes 9–10 • practice",
    topics: ["Right triangles", "Area and perimeter", "Circles", "Angles"],
    picture: [
      { diagram: "triangle", prompt: "The surveyor measured the perpendicular sides as 3 m and 4 m. How long is the missing side?", options: ["5 m", "7 m", "12 m", "25 m"], answer: 0, why: "Pythagoras: √(3² + 4²) = 5 m." },
      { diagram: "rectangle", prompt: "A dock is 8 m long and 3 m wide. What is its area?", options: ["11 m²", "22 m²", "24 m²", "48 m²"], answer: 2, why: "Area = length × width = 8 × 3 = 24 m²." },
      { diagram: "circle", prompt: "The island's circular fountain has radius 7 m. Find its circumference using π = 22/7.", options: ["154 m", "44 m", "22 m", "49 m"], answer: 1, why: "Circumference = 2πr = 2 × 22/7 × 7 = 44 m." },
      { diagram: "parallelogram", prompt: "The captain's sail forms a parallelogram of base 6 m and perpendicular height 4 m. What is its area?", options: ["10 m²", "12 m²", "20 m²", "24 m²"], answer: 3, why: "Area = base × perpendicular height = 6 × 4 = 24 m²." }
    ],
    crossword: [
      { word: "ANGLE", clue: "The amount of turn between two rays." },
      { word: "RADIUS", clue: "Distance from the centre to the edge of a circle." },
      { word: "AREA", clue: "Measure of the region enclosed by a shape." },
      { word: "LINE", clue: "A straight path that extends indefinitely in both directions." }
    ],
    matches: [
      { left: "Circle circumference", right: "2πr" },
      { left: "Rectangle area", right: "Length × width" },
      { left: "Triangle area", right: "½ × base × height" },
      { left: "Square perimeter", right: "4 × side" }
    ],
    errors: [
      { prompt: "A sailor writes: 3² + 4² = 7². Which correction is right?", options: ["3² + 4² = 5²", "3² + 4² = 14²", "3² + 4² = 25²", "3² + 4² = 12²"], answer: 0, why: "9 + 16 = 25 = 5²." },
      { prompt: "A triangle has angles 45°, 65°, and 80°. What must the last angle actually be?", options: ["90°", "70°", "110°", "65°"], answer: 1, why: "A triangle's interior angles total 180°. 180 − 45 − 65 = 70°." },
      { prompt: "The pirate says a circle with diameter 14 cm has radius 14 cm. Fix it.", options: ["Radius = 28 cm", "Radius = 3.5 cm", "Radius = 7 cm", "Radius = 14 cm"], answer: 2, why: "Radius is half the diameter." },
      { prompt: "A square of side 5 cm is labelled 'area = 20 cm²'. Find the correct area.", options: ["10 cm²", "20 cm²", "50 cm²", "25 cm²"], answer: 3, why: "Area = 5 × 5 = 25 cm²; 20 cm is its perimeter." }
    ],
    code: [
      { prompt: "Perimeter of a square of side 6 m (in m)", answers: ["24"], why: "4 × 6 = 24." },
      { prompt: "Angle supplementary to 115° (in degrees)", answers: ["65"], why: "180 − 115 = 65." },
      { prompt: "Radius of a circle with diameter 18 m (in m)", answers: ["9"], why: "18 ÷ 2 = 9." },
      { prompt: "Area of a triangle with base 10 m and height 6 m (in m²)", answers: ["30"], why: "½ × 10 × 6 = 30." }
    ]
  },
  {
    id: "motion", title: "Force & motion", subject: "Science", grade: "Classes 9–10 • practice",
    topics: ["Speed", "Net force", "Acceleration", "Newton's laws"],
    picture: [
      { diagram: "speed", prompt: "A cart travels 120 m in 20 seconds at constant speed. Find its speed.", options: ["6 m/s", "12 m/s", "24 m/s", "2.4 m/s"], answer: 0, why: "Speed = distance ÷ time = 120 ÷ 20 = 6 m/s." },
      { diagram: "force", prompt: "A crate is pulled 12 N right and 5 N left. What is the net horizontal force?", options: ["17 N right", "7 N left", "7 N right", "0 N"], answer: 2, why: "Opposing forces subtract: 12 − 5 = 7 N to the right." },
      { diagram: "acceleration", prompt: "A boat's velocity changes from 2 m/s to 10 m/s in 4 s. Find its acceleration.", options: ["3 m/s²", "2 m/s²", "8 m/s²", "4 m/s²"], answer: 1, why: "Acceleration = (10 − 2) ÷ 4 = 2 m/s²." },
      { diagram: "mass", prompt: "A 4 kg box accelerates at 3 m/s². Find the net force.", options: ["7 N", "1 N", "0.75 N", "12 N"], answer: 3, why: "Newton's second law: F = ma = 4 × 3 = 12 N." }
    ],
    crossword: [
      { word: "FORCE", clue: "A push or pull on an object." },
      { word: "SPEED", clue: "Distance travelled per unit time." },
      { word: "MOTION", clue: "Change of position with time." },
      { word: "INERTIA", clue: "An object's resistance to changing its state of motion." }
    ],
    matches: [
      { left: "Speed", right: "Distance ÷ time" },
      { left: "Acceleration", right: "Change in velocity ÷ time" },
      { left: "Net force", right: "Mass × acceleration" },
      { left: "Momentum", right: "Mass × velocity" }
    ],
    errors: [
      { prompt: "The crew claims speed and velocity are always identical. Correct the claim.", options: ["Velocity includes direction", "Speed includes direction", "Velocity has no unit", "They are always negative"], answer: 0, why: "Velocity is a vector; speed is a scalar." },
      { prompt: "A 2 kg object accelerates at 3 m/s². A student writes F = 5 N. Fix it.", options: ["1 N", "6 N", "9 N", "0 N"], answer: 1, why: "F = ma = 2 × 3 = 6 N." },
      { prompt: "A boat has constant velocity. Someone says its acceleration is 5 m/s². What is correct?", options: ["5 m/s²", "1 m/s²", "0 m/s²", "10 m/s²"], answer: 2, why: "Constant velocity means zero acceleration." },
      { prompt: "A cart travels 40 m in 8 s. Its log reads 320 m/s. Find the right speed.", options: ["32 m/s", "48 m/s", "8 m/s", "5 m/s"], answer: 3, why: "Speed = 40 ÷ 8 = 5 m/s." }
    ],
    code: [
      { prompt: "Speed for a distance of 90 m in 15 s (in m/s)", answers: ["6"], why: "90 ÷ 15 = 6." },
      { prompt: "Acceleration from 0 to 12 m/s in 3 s (in m/s²)", answers: ["4"], why: "12 ÷ 3 = 4." },
      { prompt: "Force on 5 kg accelerating at 2 m/s² (in N)", answers: ["10"], why: "5 × 2 = 10." },
      { prompt: "Momentum of 3 kg moving at 4 m/s (in kg·m/s)", answers: ["12"], why: "3 × 4 = 12." }
    ]
  }
];
