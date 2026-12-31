import { AdventureSubject, QuizQuestionData } from '../types/treasureHunt';
import { GEM_KEYS, GEM_SEQUENCE, SUBJECT_THEMES } from './treasureHuntThemes';

function makeQ(
  prefix: string,
  topicTag: string,
  rows: Array<[string, [string, string, string, string], number, string]>
): QuizQuestionData[] {
  return rows.map(([question, options, correctIndex, explanation], idx) => ({
    id: `${prefix}-q${idx + 1}`,
    question,
    options,
    correctIndex,
    explanation,
    topicTag,
  }));
}

function gemFor(idx: number) {
  return GEM_SEQUENCE[idx % GEM_SEQUENCE.length];
}

export const ADVENTURE_SUBJECTS: AdventureSubject[] = [
  {
    ...SUBJECT_THEMES.chemistry,
    supportedClasses: [9, 10, 11, 12],
    streams: ['Science (Bio-Maths)', 'Science (CS-Maths)'],
    boardSampleChapters: {
      TN_STATE: {
        9: ['Matter Around Us', 'Atomic Structure', 'Periodic Classification', 'Chemical Bonding', 'Acids, Bases & Salts'],
        10: ['Atoms & Molecules', 'Periodic Classification', 'Solutions', 'Types of Reactions', 'Carbon Compounds'],
        11: ['Basic Concepts of Chemistry', 'Quantum Mechanics', 'Periodic Properties', 'Hydrogen', 'Alkali Metals'],
        12: ['Metallurgy', 'p-Block Elements – I', 'Transition & Inner Elements', 'Coordination Chemistry', 'Solid State & Kinetics'],
      },
      CBSE: {
        9: ['Matter in Our Surroundings', 'Is Matter Pure?', 'Atoms & Molecules', 'Structure of the Atom', 'Chemical Review Lab'],
        10: ['Chemical Reactions', 'Acids, Bases & Salts', 'Metals & Non-Metals', 'Carbon & Its Compounds', 'Periodic Trends'],
        11: ['Some Basic Concepts', 'Structure of Atom', 'Chemical Bonding', 'Thermodynamics', 'Equilibrium'],
        12: ['Solutions', 'Electrochemistry', 'Chemical Kinetics', 'd & f-Block Elements', 'Coordination Compounds'],
      },
      ICSE: {
        9: ['Language of Chemistry', 'Atomic Structure', 'Periodic Table', 'Chemical Bonding', 'Gas Laws'],
        10: ['Periodic Properties', 'Chemical Bonding', 'Acids, Bases & Salts', 'Electrolysis', 'Organic Chemistry'],
      },
      ISC: {
        11: ['Stoichiometry', 'Atomic Structure', 'Chemical Bonding', 'Thermodynamics', 'p-Block Elements'],
        12: ['Solutions', 'Electrochemistry', 'Chemical Kinetics', 'd & f-Block Elements', 'Coordination Compounds'],
      },
    },
    units: [
      {
        id: 'chem-u1', unitNumber: 1, chapterCode: 'CH 01', title: 'Metallurgy & Extraction', shortTitle: 'Metallurgy',
        description: 'Ore concentration, Ellingham diagrams, smelting & refining vaults.', durationMin: 8,
        gemId: gemFor(0), keyLabel: GEM_KEYS[gemFor(0)].name,
        learningRouteParams: { subjectId: 'sub-che-12', chapterId: 'ch-che-1', topicId: 'tp-che-1-1' },
        questions: makeQ('chem-u1', 'Metallurgy', [
          ['Which method best concentrates sulphide ores like PbS and ZnS?', ['Hydraulic washing', 'Froth flotation', 'Magnetic separation', 'Leaching'], 1, 'Pine oil wets sulphide ores preferentially, carrying them to the surface froth.'],
          ['Limestone (CaCO₃) is added to a blast furnace primarily to act as a:', ['Flux removing silica as slag', 'Reducing agent', 'Oxidizing agent', 'Catalyst'], 0, 'CaO combines with SiO₂ to form molten CaSiO₃ slag.'],
          ['Which diagram plots ΔG° of oxide formation against temperature?', ['Phase diagram', 'Ellingham diagram', 'Arrhenius plot', 'Pourbaix chart'], 1, 'Ellingham diagrams guide selection of reducing agents across temperatures.'],
          ['Heating carbonate ore strongly without air to form an oxide is called:', ['Roasting', 'Calcination', 'Smelting', 'Refining'], 1, 'Calcination drives off CO₂ from carbonates in the absence of air.'],
          ['Mond’s process purifies which metal via volatile carbonyl?', ['Copper', 'Nickel', 'Zinc', 'Titanium'], 1, 'Ni(CO)₄ forms at 350 K and decomposes at 460 K to yield pure nickel.'],
        ]),
      },
      {
        id: 'chem-u2', unitNumber: 2, chapterCode: 'CH 02', title: 'p-Block Elements – I', shortTitle: 'p-Block I',
        description: 'Boron crystals, diborane bridges and allotropes of carbon.', durationMin: 8,
        gemId: gemFor(1), keyLabel: GEM_KEYS[gemFor(1)].name,
        learningRouteParams: { subjectId: 'sub-che-12', chapterId: 'ch-che-2', topicId: 'tp-che-2-1' },
        questions: makeQ('chem-u2', 'p-Block Elements', [
          ['Which boron trihalide is the strongest Lewis acid?', ['BF₃', 'BCl₃', 'BBr₃', 'BI₃'], 3, 'Weakest pπ–pπ back bonding makes BI₃ most electron-deficient.'],
          ['Boron shows a diagonal relationship with which element?', ['Carbon', 'Silicon', 'Germanium', 'Tin'], 1, 'Boron and Silicon share similar electronegativity and covalent chemistry.'],
          ['Bridging B–H–B bonds in diborane (B₂H₆) are:', ['2c–2e bonds', '3c–2e banana bonds', 'Ionic bonds', 'Metallic bonds'], 1, 'Two three-centre two-electron bonds hold diborane together.'],
          ['Which compound is called "inorganic benzene"?', ['Borax', 'Borazine (B₃N₃H₆)', 'Boric acid', 'Silica'], 1, 'Borazine is isostructural and isoelectronic with benzene.'],
          ['Hybridization of carbon in graphite layers is:', ['sp', 'sp²', 'sp³', 'sp³d'], 1, 'Graphite forms flat hexagonal sheets with sp²-hybridized carbons.'],
        ]),
      },
      {
        id: 'chem-u3', unitNumber: 3, chapterCode: 'CH 03', title: 'Transition & Inner Elements', shortTitle: 'd & f-Block',
        description: 'Coloured crystal ions, catalysis and lanthanoid contraction.', durationMin: 8,
        gemId: gemFor(2), keyLabel: GEM_KEYS[gemFor(2)].name,
        learningRouteParams: { subjectId: 'sub-che-12', chapterId: 'ch-che-3', topicId: 'tp-che-3-1' },
        questions: makeQ('chem-u3', 'd & f-Block', [
          ['Transition metal compounds appear coloured mainly due to:', ['d–d electronic transitions', 'Radioactivity', 'Hydrogen bonding', 'High mass'], 0, 'Ligand fields split d-orbitals so visible photons excite electrons.'],
          ['Lanthanoid contraction results from poor shielding by:', ['4s electrons', '4f electrons', '5p electrons', '6s electrons'], 1, 'Diffuse 4f orbitals fail to shield increasing nuclear charge effectively.'],
          ['Which ion is colourless in aqueous solution?', ['Cu²⁺', 'Fe²⁺', 'Sc³⁺', 'Ni²⁺'], 2, 'Sc³⁺ has an empty 3d⁰ configuration.'],
          ['Most stable oxidation state of all lanthanoids is:', ['+1', '+2', '+3', '+4'], 2, '+3 dominates across the entire lanthanoid series.'],
        ]),
      },
      {
        id: 'chem-u4', unitNumber: 4, chapterCode: 'CH 04', title: 'Coordination Chemistry', shortTitle: 'Coordination',
        description: 'Werner theory, ligand fields and glowing square-planar complexes.', durationMin: 8,
        gemId: gemFor(3), keyLabel: GEM_KEYS[gemFor(3)].name,
        questions: makeQ('chem-u4', 'Coordination', [
          ['Coordination number of Co in [Co(en)₃]³⁺ is:', ['3', '4', '6', '8'], 2, 'Each bidentate ethylenediamine supplies 2 donor atoms.'],
          ['Which is a strong-field ligand in the spectrochemical series?', ['I⁻', 'Cl⁻', 'H₂O', 'CN⁻'], 3, 'CN⁻ produces large Δ₀ crystal field splitting.'],
          ['Which complex is used in chemotherapy?', ['Cisplatin', 'Zeise salt', 'Alum', 'Borax'], 0, 'cis-[PtCl₂(NH₃)₂] inhibits rapid DNA division in tumor cells.'],
          ['Oxidation state of Fe in K₄[Fe(CN)₆] is:', ['+1', '+2', '+3', '+4'], 1, '4(+1) + x + 6(−1) = 0 gives x = +2.'],
        ]),
      },
      {
        id: 'chem-u5', unitNumber: 5, chapterCode: 'CH 05', title: 'Chemical Kinetics & Solids', shortTitle: 'Kinetics',
        description: 'Crystal packing, Arrhenius activation barriers and rate laws.', durationMin: 8,
        gemId: gemFor(4), keyLabel: GEM_KEYS[gemFor(4)].name,
        questions: makeQ('chem-u5', 'Kinetics', [
          ['Packing efficiency of a face-centred cubic (fcc) lattice is:', ['52.4%', '68%', '74%', '82%'], 2, 'Closest fcc packing occupies 74% of the unit cell volume.'],
          ['Unit of the first-order rate constant k is:', ['mol L⁻¹ s⁻¹', 's⁻¹', 'L mol⁻¹ s⁻¹', 'mol s⁻¹'], 1, 'Rate = k[A] gives k in inverse seconds.'],
          ['A catalyst speeds up a reaction by:', ['Increasing ΔH', 'Lowering activation energy', 'Stopping reverse reaction', 'Raising temperature'], 1, 'Catalysts open an alternate pathway with lower Eₐ.'],
          ['Half-life of a first-order reaction equals:', ['0.693 / k', '1 / k[A]₀', 'k / 0.693', '[A]₀ / 2k'], 0, 'Independent of initial reactant concentration.'],
        ]),
      },
    ],
  },
  {
    ...SUBJECT_THEMES.physics,
    supportedClasses: [9, 10, 11, 12],
    streams: ['Science (Bio-Maths)', 'Science (CS-Maths)'],
    boardSampleChapters: {
      TN_STATE: {
        9: ['Measurement', 'Motion', 'Fluids', 'Electric Charge & Current', 'Magnetism'],
        10: ['Laws of Motion', 'Optics', 'Thermal Physics', 'Electricity', 'Acoustics'],
        11: ['Nature of Physical World', 'Kinematics', 'Laws of Motion', 'Gravitation'],
        12: ['Electrostatics', 'Current Electricity', 'Magnetism & Effects', 'EM Induction & AC'],
      },
      CBSE: {
        9: ['Motion', 'Force & Laws of Motion', 'Gravitation', 'Work & Energy'],
        10: ['Light – Reflection & Refraction', 'Human Eye', 'Electricity', 'Magnetic Effects'],
        11: ['Units & Measurements', 'Motion in a Plane', 'Work, Energy & Power', 'Gravitation'],
        12: ['Electric Charges & Fields', 'Current Electricity', 'Moving Charges', 'Electromagnetic Induction'],
      },
      ICSE: {
        9: ['Measurements & Experimentation', 'Motion in One Dimension', 'Laws of Motion', 'Electricity & Magnetism'],
        10: ['Force, Work & Energy', 'Refraction of Light', 'Current Electricity', 'Electromagnetism'],
      },
      ISC: {
        11: ['Physical World & Measurement', 'Kinematics', 'Newton’s Laws', 'Gravitation'],
        12: ['Electrostatics', 'Current Electricity', 'Magnetic Effects', 'Electromagnetic Induction'],
      },
    },
    units: [
      {
        id: 'phy-u1', unitNumber: 1, chapterCode: 'CH 01', title: 'Electrostatics Orbit', shortTitle: 'Electrostatics',
        description: "Gauss's law, electric flux and planetary capacitance fields.", durationMin: 7,
        gemId: gemFor(1), keyLabel: GEM_KEYS[gemFor(1)].name,
        learningRouteParams: { subjectId: 'sub-phy-12', chapterId: 'ch-phy-1', topicId: 'tp-phy-1-1' },
        questions: makeQ('phy-u1', 'Electrostatics', [
          ['Electric field inside a hollow charged conductor is:', ['Maximum', 'Uniform', 'Zero', 'Infinite'], 2, 'Charges reside solely on the outer surface at equilibrium.'],
          ['Electric flux through a closed surface depends on:', ['Surface shape', 'Sphere radius', 'Net enclosed charge', 'Color'], 2, "Gauss's law gives Φ = q_enc / ε₀."],
          ['In parallel connection, capacitors share the same:', ['Charge', 'Potential difference', 'Volume', 'Material'], 1, 'Each parallel branch sees the full supply voltage.'],
          ['SI unit of permittivity ε₀ is:', ['C² N⁻¹ m⁻²', 'N m² C⁻²', 'V m⁻¹', 'J C⁻¹'], 0, 'Derived from Coulomb’s law.'],
        ]),
      },
      {
        id: 'phy-u2', unitNumber: 2, chapterCode: 'CH 02', title: 'Current Electricity Bay', shortTitle: 'Currents',
        description: "Kirchhoff's space circuits and Wheatstone star-bridges.", durationMin: 7,
        gemId: gemFor(2), keyLabel: GEM_KEYS[gemFor(2)].name,
        learningRouteParams: { subjectId: 'sub-phy-12', chapterId: 'ch-phy-2', topicId: 'tp-phy-2-2' },
        questions: makeQ('phy-u2', 'Current Electricity', [
          ['Kirchhoff’s Voltage Rule expresses conservation of:', ['Charge', 'Energy', 'Mass', 'Momentum'], 1, 'Net potential change around a closed loop is zero.'],
          ['Wheatstone bridge balances when:', ['P + Q = R + S', 'P / Q = R / S', 'P × Q = R × S', 'I_g = 1 A'], 1, 'Equal ratio yields zero galvanometer current.'],
          ['Current through 10 Ω across 25 V is:', ['0.4 A', '2.5 A', '15 A', '250 A'], 1, 'I = V/R = 2.5 A.'],
          ['SI unit of resistivity is:', ['Ω', 'Ω·m', 'S·m⁻¹', 'V/m'], 1, 'ρ = RA / L.'],
        ]),
      },
      {
        id: 'phy-u3', unitNumber: 3, chapterCode: 'CH 03', title: 'Magnetic Nebulae', shortTitle: 'Magnetism',
        description: 'Biot-Savart law, Lorentz forces and solar magnetospheres.', durationMin: 7,
        gemId: gemFor(3), keyLabel: GEM_KEYS[gemFor(3)].name,
        learningRouteParams: { subjectId: 'sub-phy-12', chapterId: 'ch-phy-3', topicId: 'tp-phy-3-1' },
        questions: makeQ('phy-u3', 'Magnetism', [
          ['Magnetic force on a charge moving parallel to B is:', ['qvB', 'Zero', 'qE', 'qvB/2'], 1, 'Because sin(0°) = 0.'],
          ['SI unit of magnetic field B is:', ['Weber', 'Tesla', 'Henry', 'Farad'], 1, '1 Tesla = 1 Wb/m².'],
          ['Field inside a long ideal solenoid is:', ['Zero', 'Uniform along axis', 'Radial', 'Random'], 1, 'B = μ₀nI is uniform near the core.'],
          ['Right-hand thumb rule finds the direction of:', ['Magnetic field', 'Voltage', 'Resistance', 'Charge'], 0, 'Curled fingers trace magnetic field lines.'],
        ]),
      },
      {
        id: 'phy-u4', unitNumber: 4, chapterCode: 'CH 04', title: 'EM Induction & AC', shortTitle: 'Induction',
        description: "Faraday's laws, Lenz's law and deep-space transformers.", durationMin: 7,
        gemId: gemFor(4), keyLabel: GEM_KEYS[gemFor(4)].name,
        learningRouteParams: { subjectId: 'sub-phy-12', chapterId: 'ch-phy-4', topicId: 'tp-phy-4-1' },
        questions: makeQ('phy-u4', 'EM Induction', [
          ['Lenz’s law reflects conservation of:', ['Charge', 'Energy', 'Flux', 'Mass'], 1, 'Induced current opposes the change producing it.'],
          ['SI unit of inductance is:', ['Tesla', 'Weber', 'Henry', 'Siemens'], 2, '1 H = 1 V·s/A.'],
          ['Transformers work on:', ['Self induction', 'Mutual induction', 'Static induction', 'Drift'], 1, 'Alternating flux links primary and secondary coils.'],
          ['In a pure inductor AC circuit, current lags voltage by:', ['0°', '45°', '90°', '180°'], 2, 'Voltage leads current by π/2.'],
        ]),
      },
    ],
  },
  {
    ...SUBJECT_THEMES.mathematics,
    supportedClasses: [9, 10, 11, 12],
    streams: ['Science (Bio-Maths)', 'Science (CS-Maths)'],
    boardSampleChapters: {
      TN_STATE: {
        9: ['Set Language', 'Real Numbers', 'Algebra', 'Geometry', 'Coordinate Geometry', 'Trigonometry'],
        10: ['Relations & Functions', 'Numbers & Sequences', 'Algebra', 'Geometry', 'Coordinate Geometry', 'Trigonometry'],
        11: ['Sets & Relations', 'Basic Algebra', 'Trigonometry', 'Combinatorics', 'Matrices', 'Differential Calculus'],
        12: ['Matrices & Determinants', 'Complex Numbers', 'Theory of Equations', 'Analytical Geometry', 'Vector Algebra', 'Differential Calculus'],
      },
      CBSE: {
        9: ['Number Systems', 'Polynomials', 'Coordinate Geometry', 'Lines & Angles', 'Triangles', 'Circles'],
        10: ['Real Numbers', 'Polynomials', 'Quadratic Equations', 'Arithmetic Progressions', 'Triangles', 'Trigonometry'],
        11: ['Sets', 'Relations & Functions', 'Trigonometric Functions', 'Complex Numbers', 'Conic Sections', 'Limits & Derivatives'],
        12: ['Relations & Functions', 'Matrices', 'Determinants', 'Continuity & Diff.', 'Vector Algebra', 'Integrals'],
      },
      ICSE: {
        9: ['Rational Numbers', 'Expansions', 'Factorisation', 'Linear Equations', 'Triangles', 'Trigonometry'],
        10: ['Quadratic Equations', 'Matrices', 'AP & GP', 'Similarity', 'Circles', 'Trigonometry'],
      },
      ISC: {
        11: ['Sets & Functions', 'Trigonometry', 'Complex Numbers', 'Quadratic Eqns', 'Straight Lines', 'Limits'],
        12: ['Matrices', 'Determinants', 'Inverse Trig', 'Continuity', 'Vectors', 'Definite Integrals'],
      },
    },
    units: [
      { id: 'mat-u1', unitNumber: 1, chapterCode: 'CH 01', title: 'Matrices & Determinants', shortTitle: 'Matrices', description: 'Inverse bridges, adjoints & Cramer’s rule.', durationMin: 6, gemId: gemFor(0), keyLabel: GEM_KEYS[gemFor(0)].name, learningRouteParams: { subjectId: 'sub-mat-12', chapterId: 'ch-mat-1' }, questions: makeQ('mat-u1', 'Matrices', [['A matrix is singular when:', ['|A| = 1', '|A| = 0', 'Aᵀ = A', '|A| > 0'], 1, 'Zero determinant has no inverse.'], ['(AB)⁻¹ equals:', ['A⁻¹B⁻¹', 'B⁻¹A⁻¹', 'AB', 'BA'], 1, 'Order reverses on inversion.'], ['Determinant of identity matrix Iₙ is:', ['0', 'n', '1', '-1'], 2, 'Product of diagonal 1s is 1.']]) },
      { id: 'mat-u2', unitNumber: 2, chapterCode: 'CH 02', title: 'Complex Numbers', shortTitle: 'Complex', description: 'Polar towers, modulus & De Moivre’s arch.', durationMin: 6, gemId: gemFor(1), keyLabel: GEM_KEYS[gemFor(1)].name, learningRouteParams: { subjectId: 'sub-mat-12', chapterId: 'ch-mat-2' }, questions: makeQ('mat-u2', 'Complex Numbers', [['Modulus of 3 + 4i is:', ['3', '4', '5', '7'], 2, '√(9 + 16) = 5.'], ['i⁴ equals:', ['-1', 'i', '-i', '1'], 3, '(-1)² = 1.'], ['Conjugate of 5 - 2i is:', ['-5 + 2i', '5 + 2i', '-5 - 2i', '2 - 5i'], 1, 'Flip imaginary sign.']]) },
      { id: 'mat-u3', unitNumber: 3, chapterCode: 'CH 03', title: 'Theory of Equations', shortTitle: 'Equations', description: "Vieta's riddles & polynomial roots.", durationMin: 6, gemId: gemFor(2), keyLabel: GEM_KEYS[gemFor(2)].name, learningRouteParams: { subjectId: 'sub-mat-12', chapterId: 'ch-mat-3' }, questions: makeQ('mat-u3', 'Equations', [['Sum of roots of 2x² - 6x + 5 = 0 is:', ['3', '-3', '5/2', '6'], 0, '−b/a = 6/2 = 3.'], ['Product of roots of x² - 7x + 12 = 0 is:', ['7', '-7', '12', '-12'], 2, 'c/a = 12.'], ['For equal real roots, discriminant is:', ['> 0', '= 0', '< 0', '= 1'], 1, 'b² − 4ac = 0.']]) },
      { id: 'mat-u4', unitNumber: 4, chapterCode: 'CH 04', title: 'Analytical Geometry', shortTitle: 'Conics', description: 'Parabola bridges, ellipses & tangent paths.', durationMin: 6, gemId: gemFor(3), keyLabel: GEM_KEYS[gemFor(3)].name, questions: makeQ('mat-u4', 'Conics', [['Eccentricity of a parabola is:', ['0', '1', '< 1', '> 1'], 1, 'Always e = 1.'], ['Eccentricity of a circle is:', ['0', '0.5', '1', '∞'], 0, 'Both foci coincide.'], ['x²/a² + y²/b² = 1 defines an:', ['Ellipse', 'Hyperbola', 'Parabola', 'Line'], 0, 'Standard ellipse form.']]) },
      { id: 'mat-u5', unitNumber: 5, chapterCode: 'CH 05', title: 'Vector Algebra', shortTitle: 'Vectors', description: 'Dot, cross & 3D triple-product peaks.', durationMin: 6, gemId: gemFor(4), keyLabel: GEM_KEYS[gemFor(4)].name, questions: makeQ('mat-u5', 'Vectors', [['Non-zero vectors are perpendicular if a·b =', ['1', '-1', '0', 'ab'], 2, 'cos 90° = 0.'], ['a × a equals:', ['|a|²', '1', '0 vector', '2a'], 2, 'sin 0° = 0.'], ['Triple product [a b c] gives volume of:', ['Sphere', 'Cone', 'Parallelepiped', 'Cube only'], 2, 'Scalar triple product.']]) },
      { id: 'mat-u6', unitNumber: 6, chapterCode: 'CH 06', title: 'Differential Calculus', shortTitle: 'Calculus', description: 'Rate-of-change trails & summit extrema.', durationMin: 6, gemId: gemFor(0), keyLabel: GEM_KEYS[gemFor(0)].name, questions: makeQ('mat-u6', 'Calculus', [['Derivative of sin(x) is:', ['cos(x)', '-cos(x)', 'tan(x)', '-sin(x)'], 0, 'Standard trig rule.'], ['At a local maximum, f′(x) =', ['1', '-1', '0', '∞'], 2, 'Horizontal tangent.'], ['Derivative of eˣ is:', ['xeˣ⁻¹', 'eˣ', 'ln x', '1/x'], 1, 'Self-derivative.']]) },
    ],
  },
  {
    ...SUBJECT_THEMES.biology,
    supportedClasses: [9, 10, 11, 12],
    streams: ['Science (Bio-Maths)'],
    boardSampleChapters: {
      TN_STATE: {
        9: ['Organization of Tissues', 'Plant Physiology', 'Human Organ Systems', 'World of Microbes'],
        10: ['Plant Anatomy', 'Transportation & Circulation', 'Heredity', 'Origin & Evolution'],
        11: ['The Living World', 'Cell Cycle', 'Plant Physiology', 'Neural Control'],
        12: ['Genetics & Heredity', 'Molecular Biology', 'Human Physiology', 'Ecology & Biodiversity'],
      },
      CBSE: {
        9: ['Fundamental Unit of Life', 'Tissues', 'Improvement in Food', 'Biodiversity'],
        10: ['Life Processes', 'Control & Coordination', 'How Organisms Reproduce', 'Heredity & Evolution'],
        11: ['Diversity in Living World', 'Cell Structure', 'Photosynthesis', 'Human Physiology'],
        12: ['Principles of Inheritance', 'Molecular Basis', 'Human Health & Disease', 'Ecosystem & Biodiversity'],
      },
      ICSE: {
        9: ['Cell – Unit of Life', 'Tissues', 'Flower & Pollination', 'Human Digestive System'],
        10: ['Cell Division', 'Genetics', 'Photosynthesis', 'Circulatory System'],
      },
      ISC: {
        11: ['Living World', 'Structural Organisation', 'Plant Physiology', 'Human Physiology'],
        12: ['Genetics & Evolution', 'Molecular Biology', 'Biotechnology', 'Ecology'],
      },
    },
    units: [
      { id: 'bio-u1', unitNumber: 1, chapterCode: 'CH 01', title: 'Genetics & Heredity', shortTitle: 'Genetics', description: 'Mendelian fern gardens & chromosomal trails.', durationMin: 6, gemId: gemFor(2), keyLabel: GEM_KEYS[gemFor(2)].name, questions: makeQ('bio-u1', 'Genetics', [['Phenotypic ratio of Mendelian dihybrid cross:', ['3:1', '1:2:1', '9:3:3:1', '9:7'], 2, 'Independent assortment.'], ['Alternate forms of a gene are:', ['Alleles', 'Codons', 'Plasmids', 'Spindle'], 0, 'Same locus variants.'], ['Chromosomal theory proposed by:', ['Sutton & Boveri', 'Watson & Crick', 'Darwin', 'Pasteur'], 0, 'Linked genes to chromosomes.']]) },
      { id: 'bio-u2', unitNumber: 2, chapterCode: 'CH 02', title: 'Molecular Biology', shortTitle: 'DNA & RNA', description: 'Replication streams & protein cascades.', durationMin: 6, gemId: gemFor(1), keyLabel: GEM_KEYS[gemFor(1)].name, questions: makeQ('bio-u2', 'Molecular Biology', [['Enzyme synthesizing mRNA from DNA:', ['Helicase', 'RNA polymerase', 'Ligase', 'Pepsin'], 1, 'Drives transcription.'], ['In DNA, Adenine pairs with:', ['Cytosine', 'Guanine', 'Thymine', 'Uracil'], 2, 'Two hydrogen bonds.'], ['Common start codon is:', ['UAA', 'UAG', 'AUG', 'UGA'], 2, 'Codes for methionine.']]) },
      { id: 'bio-u3', unitNumber: 3, chapterCode: 'CH 03', title: 'Human Physiology', shortTitle: 'Physiology', description: 'Neural pathways, circulation & immunity.', durationMin: 6, gemId: gemFor(0), keyLabel: GEM_KEYS[gemFor(0)].name, questions: makeQ('bio-u3', 'Physiology', [['Functional unit of kidney:', ['Neuron', 'Nephron', 'Alveolus', 'Axon'], 1, 'Filters plasma.'], ['Pacemaker of human heart:', ['AV node', 'SA node', 'Vein', 'Aorta'], 1, 'Initiates heartbeat.'], ['Antibodies are secreted by:', ['B-lymphocytes', 'RBCs', 'Platelets', 'Neurons'], 0, 'Humoral immunity.']]) },
      { id: 'bio-u4', unitNumber: 4, chapterCode: 'CH 04', title: 'Ecology & Biodiversity', shortTitle: 'Ecology', description: 'Waterfall biomes, food webs & conservation.', durationMin: 6, gemId: gemFor(4), keyLabel: GEM_KEYS[gemFor(4)].name, questions: makeQ('bio-u4', 'Ecology', [['Energy transferred per trophic level (10% law):', ['1%', '10%', '50%', '90%'], 1, 'Most energy is lost as heat.'], ['Pyramid of energy is always:', ['Inverted', 'Upright', 'Circular', 'Flat'], 1, 'Energy strictly decreases upward.'], ['Red Data Book tracks:', ['Soils', 'Threatened species', 'Rivers', 'Laws'], 1, 'Published by IUCN.']]) },
    ],
  },
  {
    ...SUBJECT_THEMES.computer_science,
    supportedClasses: [9, 10, 11, 12],
    streams: ['Science (CS-Maths)'],
    boardSampleChapters: {
      TN_STATE: {
        9: ['Fundamentals of Computers', 'Operating Systems', 'HTML Basics', 'Python Intro', 'Cyber Safety'],
        10: ['Networking Basics', 'Database Concepts', 'Algorithm Logic', 'Web Design', 'Ethical Computing'],
        11: ['Computer Organization', 'Boolean Algebra', 'C++ Basics', 'Data Structures', 'Ethics'],
        12: ['Functions & Abstraction', 'Python Structures', 'Algorithms & Complexity', 'Databases & SQL', 'Networks & Security'],
      },
      CBSE: {
        9: ['Computer Systems', 'Cyber Safety', 'Scratch/Python Basics', 'Networking', 'Digital Citizenship'],
        10: ['Internet Protocols', 'HTML & CSS', 'Database Intro', 'Cyber Ethics', 'Web Applications'],
        11: ['Encoding & Boolean', 'Flow of Control', 'Lists & Dictionaries', 'Tuples & Strings', 'Society & Law'],
        12: ['Functions & Scope', 'File Handling', 'Stacks & Queues', 'SQL Databases', 'Computer Networks'],
      },
      ICSE: {
        9: ['OOP Concepts', 'Values & Data Types', 'Conditional Constructs', 'Loops in Java', 'Computing Ethics'],
        10: ['Class as Basis', 'User-Defined Methods', 'Arrays', 'String Handling', 'Encapsulation'],
      },
      ISC: {
        11: ['Boolean Algebra', 'Data Representation', 'Java Methods', 'Recursion', 'Hardware Logic'],
        12: ['Boolean Logic', 'Inheritance', 'Stacks & Queues', 'Recursion', 'Networks & Security'],
      },
    },
    units: [
      { id: 'cs-u1', unitNumber: 1, chapterCode: 'CH 01', title: 'Functions & Abstraction', shortTitle: 'Functions', description: 'Pure portals, recursion gates & ADT nodes.', durationMin: 6, gemId: gemFor(3), keyLabel: GEM_KEYS[gemFor(3)].name, learningRouteParams: { subjectId: 'sub-cs-12', chapterId: 'ch-cs-1' }, questions: makeQ('cs-u1', 'Functions', [['A pure function always:', ['Mutates globals', 'Returns same output for same input', 'Uses random()', 'Prints text'], 1, 'Zero side effects.'], ['Every recursive function needs a:', ['For loop', 'Base case', 'Database', 'Class'], 1, 'Stops infinite stack growth.'], ['ADT stands for:', ['Abstract Data Type', 'Array Data Table', 'Auto Debug Tool', 'Active Disk'], 0, 'Hides representation details.']]) },
      { id: 'cs-u2', unitNumber: 2, chapterCode: 'CH 02', title: 'Python Data Structures', shortTitle: 'Python', description: 'Immutable tuples, dynamic lists & hash maps.', durationMin: 6, gemId: gemFor(1), keyLabel: GEM_KEYS[gemFor(1)].name, learningRouteParams: { subjectId: 'sub-cs-12', chapterId: 'ch-cs-2' }, questions: makeQ('cs-u2', 'Python', [['Which collection is immutable?', ['List', 'Dict', 'Tuple', 'Set'], 2, 'Cannot be edited in place.'], ['Average dict key lookup complexity:', ['O(n)', 'O(n²)', 'O(1)', 'O(log n)'], 2, 'Hash table lookup.'], ['Adds one element to end of list:', ['append()', 'delete()', 'pop()', 'cut()'], 0, 'In-place insertion.']]) },
      { id: 'cs-u3', unitNumber: 3, chapterCode: 'CH 03', title: 'Algorithms & Complexity', shortTitle: 'Algorithms', description: 'Binary search lasers & Big-O neon grids.', durationMin: 6, gemId: gemFor(2), keyLabel: GEM_KEYS[gemFor(2)].name, questions: makeQ('cs-u3', 'Algorithms', [['Binary search requires input to be:', ['Random', 'Sorted', 'Primes', 'Reversed'], 1, 'Allows halving each step.'], ['Binary search time complexity:', ['O(1)', 'O(log n)', 'O(n)', 'O(n²)'], 1, 'Logarithmic scaling.'], ['FIFO describes a:', ['Stack', 'Queue', 'Tree', 'Heap'], 1, 'First In First Out.']]) },
      { id: 'cs-u4', unitNumber: 4, chapterCode: 'CH 04', title: 'Databases & SQL', shortTitle: 'SQL', description: 'Primary keys, normalization & query circuits.', durationMin: 6, gemId: gemFor(4), keyLabel: GEM_KEYS[gemFor(4)].name, questions: makeQ('cs-u4', 'SQL', [['Primary key must be:', ['Nullable', 'Unique & NOT NULL', 'Text only', 'Duplicated'], 1, 'Uniquely identifies rows.'], ['Clause filtering rows before grouping:', ['WHERE', 'ORDER BY', 'JOIN', 'LIMIT'], 0, 'Applies row predicate.'], ['Form removing partial dependency:', ['1NF', '2NF', '3NF', '0NF'], 1, 'Requires full key dependency.']]) },
      { id: 'cs-u5', unitNumber: 5, chapterCode: 'CH 05', title: 'Networks & Security', shortTitle: 'Networks', description: 'TLS portals, DNS relays & firewall shields.', durationMin: 6, gemId: gemFor(0), keyLabel: GEM_KEYS[gemFor(0)].name, questions: makeQ('cs-u5', 'Networks', [['Standard port for HTTPS:', ['21', '80', '443', '3306'], 2, 'Encrypted TLS web traffic.'], ['DNS translates:', ['IP to MAC', 'Domain names to IP', 'Files to bits', 'HTML to CSS'], 1, 'Name resolution service.'], ['Reliable ordered transport protocol:', ['UDP', 'TCP', 'ICMP', 'ARP'], 1, 'Uses sequence numbers & ACKs.']]) },
    ],
  },
  {
    ...SUBJECT_THEMES.history,
    supportedClasses: [9, 10, 11, 12],
    streams: ['Humanities & Social Sciences'],
    boardSampleChapters: {
      TN_STATE: {
        9: ['Early Civilizations', 'Sangam Age Temples', 'Medieval India', 'Age of Revolutions'],
        10: ['World War I & Aftermath', 'Anti-Colonial Movements', 'Freedom Struggle in TN', 'Social Transformation'],
        11: ['Early India to Mauryas', 'Chola Administration', 'Mughal Architecture', 'Advent of Europeans'],
        12: ['Rise of Nationalism', 'Gandhian Era', 'Constitutional Framing', 'Modern World Treaties'],
      },
      CBSE: {
        9: ['The French Revolution', 'Socialism in Europe', 'Nazism & Rise of Hitler', 'Forest Society'],
        10: ['Nationalism in Europe', 'Nationalism in India', 'Age of Industrialisation', 'Print Culture'],
        11: ['Writing & City Life', 'An Empire Across Continents', 'Nomadic Empires', 'Changing Cultural Traditions'],
        12: ['Bricks, Beads & Bones', 'Kings, Farmers & Towns', 'Through the Eyes of Travellers', 'Mahatma Gandhi'],
      },
      ICSE: {
        9: ['Harappan Civilization', 'The Vedic Period', 'Mauryan Empire', 'The Renaissance'],
        10: ['First War of Independence', 'Growth of Nationalism', 'Mahatma Gandhi', 'First World War'],
      },
      ISC: {
        11: ['Growth of Nationalism', 'Emergence of Colonialism', 'World Wars', 'Cold War Era'],
        12: ['Indian Independence', 'Post-Independence India', 'World History 1919–45', 'Decolonization'],
      },
    },
    units: [
      { id: 'his-u1', unitNumber: 1, chapterCode: 'CH 01', title: 'Indus & Early Temples', shortTitle: 'Ancient', description: 'Harappan seals, dockyards and urban citadel planning.', durationMin: 6, gemId: gemFor(4), keyLabel: GEM_KEYS[gemFor(4)].name, questions: makeQ('his-u1', 'Ancient India', [['Which Harappan site is famous for its tidal dockyard?', ['Harappa', 'Lothal', 'Kalibangan', 'Ropar'], 1, 'Lothal in Gujarat featured an engineered brick dockyard.'], ['Great Bath was unearthed at:', ['Mohenjo-daro', 'Dholavira', 'Banawali', 'Chanhudaro'], 0, 'A watertight baked-brick public tank.'], ['Indus seals were predominantly carved from:', ['Steatite', 'Marble', 'Gold', 'Glass'], 0, 'Soft soapstone hardened by firing.']]) },
      { id: 'his-u2', unitNumber: 2, chapterCode: 'CH 02', title: 'Classical Empires & Art', shortTitle: 'Empires', description: 'Chola bronzes, Ashokan edicts & temple inscriptions.', durationMin: 6, gemId: gemFor(0), keyLabel: GEM_KEYS[gemFor(0)].name, questions: makeQ('his-u2', 'Empires', [['Brihadeeswarar Temple at Thanjavur was built by:', ['Rajaraja Chola I', 'Rajendra II', 'Pallava Mahendravarman', 'Krishnadevaraya'], 0, 'Completed around 1010 CE in Dravidian granite style.'], ['Ashoka’s edicts were primarily engraved in which script?', ['Brahmi', 'Devanagari', 'Tamil-Brahmi only', 'Cuneiform'], 0, 'Deciphered by James Prinsep in 1837.'], ['Sangam literature flourished primarily in ancient:', ['Tamilakam', 'Magadha', 'Kalinga', 'Awadh'], 0, 'Patronized by the Pandya rulers of Madurai.']]) },
      { id: 'his-u3', unitNumber: 3, chapterCode: 'CH 03', title: 'Age of Revolutions', shortTitle: 'Revolutions', description: 'French liberty charters & industrial transformations.', durationMin: 6, gemId: gemFor(3), keyLabel: GEM_KEYS[gemFor(3)].name, questions: makeQ('his-u3', 'Modern Era', [['The French Revolution began in which year?', ['1776', '1789', '1815', '1848'], 1, 'Storming of the Bastille took place on 14 July 1789.'], ['Steam engine was greatly improved by:', ['James Watt', 'Galileo', 'Pasteur', 'Faraday'], 0, 'Separate condenser made industrial steam viable.'], ['Which charter proclaimed "Liberty, Equality, Fraternity"?', ['Magna Carta', 'Declaration of Rights of Man', 'Treaty of Vienna', 'Atlantic Charter'], 1, 'Adopted by the French National Assembly in 1789.']]) },
      { id: 'his-u4', unitNumber: 4, chapterCode: 'CH 04', title: 'Indian Freedom Movement', shortTitle: 'Independence', description: 'Dandi March, Quit India & constitutional archives.', durationMin: 6, gemId: gemFor(2), keyLabel: GEM_KEYS[gemFor(2)].name, questions: makeQ('his-u4', 'Freedom Struggle', [['The Dandi Salt March took place in:', ['1920', '1930', '1942', '1947'], 1, 'Launched in March–April 1930 against the salt tax.'], ['Chairman of the Drafting Committee of the Indian Constitution:', ['Dr. B. R. Ambedkar', 'Dr. Rajendra Prasad', 'Jawaharlal Nehru', 'Sardar Patel'], 0, 'Guided the drafting from 1947 to 1949.'], ['Quit India Movement was launched in:', ['August 1942', 'January 1930', 'May 1945', 'June 1946'], 0, 'Called at the Bombay session of the Congress.']]) },
    ],
  },
  {
    ...SUBJECT_THEMES.geography,
    supportedClasses: [9, 10, 11, 12],
    streams: ['Humanities & Social Sciences'],
    boardSampleChapters: {
      TN_STATE: {
        9: ['Lithosphere & Plates', 'Atmosphere', 'Hydrosphere', 'Biosphere', 'Mapping Skills'],
        10: ['India – Location & Relief', 'Climate & Natural Vegetation', 'Agriculture', 'Resources & Industries', 'Population & Transport'],
        11: ['Solar System & Earth', 'Geomorphology', 'Climatology', 'Oceanography', 'Biogeography'],
        12: ['Human Geography', 'Settlement Patterns', 'Resources & Trade', 'Environmental Challenges', 'Remote Sensing GIS'],
      },
      CBSE: {
        9: ['India – Size & Location', 'Physical Features', 'Drainage', 'Climate', 'Population'],
        10: ['Resources & Development', 'Water Resources', 'Agriculture', 'Minerals & Energy', 'Lifelines of Economy'],
        11: ['Interior of the Earth', 'Landforms', 'Atmospheric Circulation', 'Water in Oceans', 'Biodiversity'],
        12: ['World Population', 'Human Settlements', 'Primary Activities', 'Transport & Trade', 'Sustainable Dev.'],
      },
      ICSE: {
        9: ['Earth as a Planet', 'Landforms of Earth', 'Hydrosphere', 'Atmosphere', 'Natural Regions'],
        10: ['Climate of India', 'Soil Resources', 'Water Resources', 'Mineral Resources', 'Transport'],
      },
      ISC: {
        11: ['Geomorphology', 'Climatology', 'Oceanography', 'Environmental Mgmt', 'Cartography'],
        12: ['Physical Environment', 'Population Geography', 'Agriculture & Industry', 'Regional Planning', 'GIS Maps'],
      },
    },
    units: [
      { id: 'geo-u1', unitNumber: 1, chapterCode: 'CH 01', title: 'Mountains & Lithosphere', shortTitle: 'Mountains', description: 'Tectonic peaks, fold ranges & volcanic arcs.', durationMin: 6, gemId: gemFor(1), keyLabel: GEM_KEYS[gemFor(1)].name, questions: makeQ('geo-u1', 'Lithosphere', [['The Himalayas are classified as:', ['Block mountains', 'Young fold mountains', 'Residual hills', 'Shield domes'], 1, 'Formed by Indian–Eurasian plate convergence.'], ['Earth’s outermost solid layer is the:', ['Outer core', 'Crust', 'Mantle', 'Inner core'], 1, 'Continental and oceanic crust make up the surface.'], ['Scale measuring earthquake magnitude:', ['Barometer', 'Richter / Moment scale', 'Hygrometer', 'Beaufort'], 1, 'Quantifies seismic energy release.']]) },
      { id: 'geo-u2', unitNumber: 2, chapterCode: 'CH 02', title: 'Rivers & Drainage Basins', shortTitle: 'Drainage', description: 'Delta plains, watershed divides & perennial rivers.', durationMin: 6, gemId: gemFor(2), keyLabel: GEM_KEYS[gemFor(2)].name, questions: makeQ('geo-u2', 'Drainage', [['Which river is known as the "Dakshina Ganga"?', ['Godavari', 'Cauvery', 'Narmada', 'Tapi'], 0, 'Largest peninsular river system by basin area.'], ['Delta shared by Ganga and Brahmaputra:', ['Sundarbans', 'Nile Delta', 'Mekong Delta', 'Indus Delta'], 0, 'World’s largest mangrove delta.'], ['West-flowing rift-valley river in India:', ['Narmada', 'Mahanadi', 'Krishna', 'Godavari'], 0, 'Drains into the Arabian Sea.']]) },
      { id: 'geo-u3', unitNumber: 3, chapterCode: 'CH 03', title: 'Climate & Monsoons', shortTitle: 'Climate', description: 'Jet streams, atmospheric layers & monsoon winds.', durationMin: 6, gemId: gemFor(4), keyLabel: GEM_KEYS[gemFor(4)].name, questions: makeQ('geo-u3', 'Climate', [['Atmospheric layer containing the ozone shield:', ['Troposphere', 'Stratosphere', 'Mesosphere', 'Thermosphere'], 1, 'Absorbs harmful UV radiation.'], ['Most of Tamil Nadu receives maximum rainfall from:', ['Southwest monsoon', 'Northeast retreating monsoon', 'Western disturbances', 'Loo winds'], 1, 'October–December northeast trade winds pick up Bay of Bengal moisture.'], ['Lines joining equal atmospheric pressure on maps:', ['Isotherms', 'Isobars', 'Isohyets', 'Contours'], 1, 'Show cyclones and anticyclones clearly.']]) },
      { id: 'geo-u4', unitNumber: 4, chapterCode: 'CH 04', title: 'Oceans & Hydrosphere', shortTitle: 'Oceans', description: 'Oceanic trenches, currents & coral atolls.', durationMin: 6, gemId: gemFor(1), keyLabel: GEM_KEYS[gemFor(1)].name, questions: makeQ('geo-u4', 'Oceanography', [['Deepest known oceanic trench on Earth:', ['Tonga Trench', 'Mariana Trench', 'Java Trench', 'Puerto Rico'], 1, 'Challenger Deep lies in the western Pacific.'], ['Average salinity of open ocean water is roughly:', ['5 g/kg', '15 g/kg', '35 g/kg', '75 g/kg'], 2, 'Measured as 35 parts per thousand (‰).'], ['Warm ocean current flowing along Europe’s west coast:', ['Labrador', 'Gulf Stream / N. Atlantic Drift', 'Peru Current', 'Canary'], 1, 'Moderates winter temperatures in Western Europe.']]) },
      { id: 'geo-u5', unitNumber: 5, chapterCode: 'CH 05', title: 'Maps & Remote Sensing', shortTitle: 'GIS Maps', description: 'Topographic contours, latitudes & satellite imagery.', durationMin: 6, gemId: gemFor(3), keyLabel: GEM_KEYS[gemFor(3)].name, questions: makeQ('geo-u5', 'Cartography', [['Lines connecting equal elevation above sea level:', ['Contours', 'Isobars', 'Meridians', 'Isotherms'], 0, 'Close contours indicate steep slopes.'], ['0° longitude passing through Greenwich is the:', ['Equator', 'Prime Meridian', 'Tropic of Cancer', 'Arctic Circle'], 1, 'Reference meridian for UTC time zones.'], ['GIS stands for:', ['Geographic Information System', 'Global Index Service', 'Geo Imaging Scale', 'Grid Input Sheet'], 0, 'Captures and analyzes spatial layers.']]) },
    ],
  },
];
