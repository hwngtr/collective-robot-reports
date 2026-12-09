import { Block, type Article } from './types'

export const kinematicsArticle: Article = {
  slug: '01-kinematics-and-planning',
  title: 'Wheel Constraints Decide Which Paths Exist',
  subtitle: 'Differential drive, configuration space, potential fields and the dynamic window.',
  abstract:
    'A differential-drive robot can reach every pose $(x, y, \\theta)$ in a room, but it can move instantaneously in only two directions. This single nonholonomic constraint runs from wheel geometry through configuration space. It explains why potential fields stall in symmetric traps and why real-time obstacle avoidance must plan directly in velocity space.',
  readMinutes: 10,
  sections: [
    {
      id: 'introduction',
      title: 'Introduction',
      blocks: [
        Block.Paragraph({
          text: 'In an indoor corridor, a two-wheeled differential-drive robot such as the EPFL Khepera or our course\'s test platform has three degrees of freedom in the plane: position $x$, position $y$, and heading $\\theta$. The test platform has wheel radius $r = 0.05\\text{ m}$ and wheel half-track $l = 0.15\\text{ m}$ (track width $0.3\\text{ m}$). Its instantaneous lateral velocity is locked to $v_y = 0$, because the wheels cannot slide sideways. The degree of mobility is therefore $\\delta_m = 2$, even though the reachable workspace has dimension 3. A global path planner that ignores this kinematic bottleneck gives the controller curves that the chassis cannot execute without stopping and re-orienting.',
        }),
        Block.Callout({
          tone: 'Note',
          title: 'Course arc',
          text: 'Lecture 1 frames mobile robotics around the Sense-Plan-Act loop and six core tasks. Lectures 3, 4, and 6 solve Task 1 (moving to a goal) and Task 2 (avoiding obstacles).',
        }),
        Block.Paragraph({
          text: 'This report follows our single differential-drive platform through the mechanical and algorithmic stack of Part I. It covers the Sense-Plan-Act loop (Lecture 1) and wheel taxonomy (Lecture 3), the formal rolling and sliding constraints (Lecture 4), and global planning and velocity-space obstacle avoidance (Lecture 6). Two live figures let you test the exact equations from the lectures and see where classical planners fail.',
        }),
      ],
    },
    {
      id: 'instantaneous-center-of-rotation',
      title: 'Two wheel velocities fix an instantaneous center of rotation',
      blocks: [
        Block.Paragraph({
          text: 'Kinematics studies robot motion purely through geometry and velocity, and sets aside forces and torques (Lecture 4, p. 13). In the global inertial frame $I$, the pose of the robot is $p = (x, y, \\theta)^T$. Mapping a global velocity vector ${}^I\\dot{p}$ into the body frame $R$ of the robot applies the planar rotation matrix $R(\\theta)$:',
        }),
        Block.Math({
          tex: '{}^R\\dot{p} = R(\\theta)\\,{}^I\\dot{p}, \\qquad R(\\theta) = \\begin{pmatrix} \\cos\\theta & \\sin\\theta & 0 \\\\ -\\sin\\theta & \\cos\\theta & 0 \\\\ 0 & 0 & 1 \\end{pmatrix}',
          display: true,
        }),
        Block.Paragraph({
          text: 'A differential-drive robot has two fixed standard wheels of radius $r$, mounted at distance $l$ on either side of center $P$. The wheels spin at angular rates $\\dot{\\varphi}_1$ (right) and $\\dot{\\varphi}_2$ (left). The forward kinematics map the wheel speeds directly to the body-frame twist $(v_x, v_y, \\omega)^T$ and the global velocity $\\dot{p}_I = R(\\theta)^T \\dot{p}_R$ (Lecture 4, pp. 18-21):',
        }),
        Block.Math({
          tex: 'v_x = \\frac{r\\dot{\\varphi}_1 + r\\dot{\\varphi}_2}{2}, \\qquad v_y = 0, \\qquad \\omega = \\frac{r\\dot{\\varphi}_1 - r\\dot{\\varphi}_2}{2l}, \\qquad D = l\\,\\frac{\\dot{\\varphi}_1 + \\dot{\\varphi}_2}{\\dot{\\varphi}_1 - \\dot{\\varphi}_2}',
          display: true,
        }),
        Block.FormulaPlot({
          tex: 'v_{l,r} = v \\mp \\omega l',
          figureId: 'formula-wheel-speeds',
          caption:
            'Normalizing by forward speed makes the differential-drive kinematics universal: the two wheel speeds cross at v and separate linearly with turn rate.',
        }),
        Block.Callout({
          tone: 'Note',
          title: 'Notation check',
          text: 'Lecture 4, pp. 17-20, define $l$ as the half-distance from center $P$ to each wheel. The Group exercise on p. 22 labels the wheelbase (full track) as $0.3\\text{ m}$. The interactive simulator uses $l$ as half-track ($l = 0.15\\text{ m}$ on this platform), so the formula $\\omega = r(\\dot\\varphi_1 - \\dot\\varphi_2)/(2l)$ matches pp. 20-21 verbatim.',
        }),
        Block.Paragraph({
          text: 'Every wheel axis is perpendicular to the direction of roll. For the chassis to move without slipping, all wheel-axis lines must intersect at a single point: the Instantaneous Center of Rotation (ICR). The ICR is at signed distance $D$ along the axle from $P$. When $\\dot{\\varphi}_1 = \\dot{\\varphi}_2$, $D \\to \\infty$ and the robot drives straight. When $\\dot{\\varphi}_1 = -\\dot{\\varphi}_2$, $D = 0$ and the robot spins in place around $P$. When one wheel stops ($\\dot{\\varphi}_1 = 0$), $D = -l$ and the robot pivots around the contact point of the stationary wheel.',
        }),
        Block.Paragraph({
          text: 'Figure 1. Differential-drive wheel speeds lock the chassis to a circular arc around the ICR.',
        }),
        Block.Figure({
          figureId: 'canvas-dd',
          caption:
            'Presets G1 through G5 reproduce the exact five cases from Lecture 4, p. 22 ($r = 0.05\\text{ m}$). The cobalt curve integrates $\\dot{p}_I = R(\\theta)^T\\dot{p}_R$ over duration $T$. The vermilion crosshair marks the Instantaneous Center of Rotation (ICR). Dashed rays trace the perpendicular wheel-axis lines that force $v_y = 0$. Try switching from G1 (straight, $D = \\infty$) to G4 (pure spin, $D = 0$) and G5 (pivot on the left wheel).',
          description:
            'The blue chassis path, wheel contact points, dashed wheel-axis rays, and instantaneous centre are shown on metric axes.',
        }),
      ],
    },
    {
      id: 'nonholonomic-sliding-constraint',
      title: 'Standard wheels impose a nonholonomic sliding constraint that limits mobility',
      blocks: [
        Block.Paragraph({
          text: 'Some four-wheeled robots move sideways, but differential-drive and car-like platforms cannot. Lecture 3 (pp. 20-28) classifies wheels into four families: standard, caster, Swedish (Mecanum, with rollers at $\\gamma = 45^\\circ$ or $90^\\circ$), and spherical. Lecture 4 (pp. 27-35) turns the contact geometry of each wheel into two linear velocity constraints in polar mounting coordinates $(l, \\alpha)$ and steering angle $\\beta$. Synchro-drive kinematics and full omnidirectional control sit outside this layer and are omitted here.',
        }),
        Block.Paragraph({
          text: 'In Siegwart, Nourbakhsh, and Scaramuzza (2011, Ch. 3), a standard wheel obeys a rolling constraint along the wheel plane and a sliding constraint orthogonal to it:',
        }),
        Block.Math({
          tex: '\\bigl[\\sin(\\alpha+\\beta)\\quad -\\cos(\\alpha+\\beta)\\quad -l\\cos\\beta\\bigr]\\,R(\\theta)\\dot{p} - r\\dot{\\varphi} = 0 \\qquad \\text{(rolling)}',
          display: true,
        }),
        Block.Math({
          tex: '\\bigl[\\cos(\\alpha+\\beta)\\quad \\sin(\\alpha+\\beta)\\quad l\\sin\\beta\\bigr]\\,R(\\theta)\\dot{p} = 0 \\qquad \\text{(no lateral slip)}',
          display: true,
        }),
        Block.Callout({
          tone: 'Note',
          title: 'OCR verification note',
          text: 'The extracted notes for Lecture 4, pp. 28, 30, and 32, print $l\\cos\\beta$ in the sliding constraint. A cross-check against Siegwart et al. (2011, Ch. 3) confirms that the exact geometric projection for no lateral slip is $l\\sin\\beta$. This is consistent with $l\\sin(\\beta+\\gamma)$ on L4 p. 31 for Swedish wheels.',
        }),
        Block.Paragraph({
          text: 'Caster, Swedish, and spherical wheels add passive degrees of freedom ($\\dot{\\beta}$ offset or free rollers $\\dot{\\varphi}_{sw}$). These degrees of freedom absorb sideways velocity without locking the chassis. Therefore, only fixed ($N_f$) and steered ($N_s$) standard wheels restrict the instantaneous motion of the mobile base. They stack into $C(\\beta_s)R(\\theta)\\dot{p} = 0$ (Lecture 4, p. 35). The rank of $C(\\beta_s)$ yields three structural invariants:',
        }),
        Block.List({
          ordered: false,
          items: [
            'Degree of mobility: $\\delta_m = \\dim(\\mathcal{N}(C(\\beta_s))) = 3 - \\mathrm{rank}(C(\\beta_s))$. It gives the number of independent velocity directions that the robot can execute immediately without re-orienting the steering wheels.',
            'Degree of steerability: $\\delta_s = \\mathrm{rank}(C_s(\\beta_s))$. It gives the number of independent steering angles that can reshape the ICR.',
            'Degree of maneuverability: $\\delta_M = \\delta_m + \\delta_s$. It is the total mobility-plus-steering budget, at most 3 in the plane.',
          ],
        }),
        Block.List({
          ordered: false,
          items: [
            'Omnidirectional (Swedish/Mecanum): $\\delta_m = 3$, $\\delta_s = 0$, $\\delta_M = 3$, holonomic. Course example: KUKA YouBot, CMU Uranus.',
            'Differential drive: $\\delta_m = 2$, $\\delta_s = 0$, $\\delta_M = 2$, nonholonomic. Course example: EPFL Khepera, Hyperbot Chip.',
            'Tricycle / Ackermann car: $\\delta_m = 1$, $\\delta_s = 1$, $\\delta_M = 2$, nonholonomic. Course example: standard road vehicle.',
            'Synchronous drive: $\\delta_m = 1$, $\\delta_s = 1$, $\\delta_M = 2$, nonholonomic. Course example: coupled 3-wheel synchro base.',
            'Two-steer omnidirectional: $\\delta_m = 1$, $\\delta_s = 2$, $\\delta_M = 3$, nonholonomic. Course example: Hyperion (4WD/4WS).',
          ],
        }),
        Block.Paragraph({
          text: 'A constraint is holonomic if it can be integrated into an equation of positions and time alone. It is nonholonomic if it links velocities in a non-integrable way (Lecture 4, p. 41). The standard-wheel sliding constraint is nonholonomic. A differential-drive robot ($\\delta_m = 2$) or a car ($\\delta_m = 1, \\delta_s = 1$) can therefore still reach every 3D pose $(x, y, \\theta)$ in free space. A driver does the same when they parallel-park by chaining forward and reverse arcs. The cost is maneuver complexity, which directly constrains path planning.',
        }),
      ],
    },
    {
      id: 'potential-fields-and-dwa',
      title:
        'Potential fields stall in symmetric traps where discrete search and velocity-space planners escape',
      blocks: [
        Block.Paragraph({
          text: 'Global path planning abstracts the physical footprint $A(q)$ of the robot into a single point inside Configuration Space ($C$-space). There, $C_{obs} = \\{q \\in C \\mid A(q) \\cap O \\neq \\emptyset\\}$ and $C_{free} = C \\setminus C_{obs}$ (Lecture 6, p. 16). Two classical planning families operate on $C_{free}$:',
        }),
        Block.List({
          ordered: false,
          items: [
            'Graph and grid search: DFS, BFS, Dijkstra, A* with $f(n) = g(n) + h(n)$, and Wavefront BFS. Wavefront BFS propagates unit cost, $\\text{value}(c\') = \\text{value}(c) + 1$, from the goal (8-connected in the figure below, hence Chebyshev distance; Lecture 6 draws the 4-connected Manhattan form). These methods are sound and resolution-complete on discrete maps. Randomized RRT covers high-dimensional spaces (Lecture 6, pp. 19-23).',
            'Artificial potential fields: assign a quadratic attractive bowl around $q_{goal}$ and an inverse-distance repulsive barrier inside radius $\\rho_0$ of each obstacle $q_o$. Then follow $F(q) = -\\nabla U(q)$ (Lecture 6, pp. 26-31):',
          ],
        }),
        Block.Math({
          tex: 'U_{attr}(q) = \\frac{1}{2}k_a\\|q - q_{goal}\\|^2, \\qquad U_{rep}(q) = \\begin{cases} \\dfrac{1}{2}k_r\\left(\\dfrac{1}{\\rho(q)} - \\dfrac{1}{\\rho_0}\\right)^2, & \\rho(q) \\le \\rho_0 \\\\ 0, & \\rho(q) > \\rho_0 \\end{cases}',
          display: true,
        }),
        Block.FormulaPlot({
          tex: 'U_{rep} = \\tfrac{1}{2}k_r\\left(\\tfrac{1}{\\rho} - \\tfrac{1}{\\rho_0}\\right)^2',
          figureId: 'formula-repulsion',
          caption:
            'Normalized by its coefficient, the repulsive barrier is infinite at contact and vanishes at the influence radius; most of the force lives in the last fraction of the radius.',
        }),
        Block.Math({
          tex: 'F(q) = -k_a(q - q_{goal}) + \\sum_{\\rho(q)\\le\\rho_0} k_r\\left(\\frac{1}{\\rho(q)} - \\frac{1}{\\rho_0}\\right)\\frac{1}{\\rho(q)^2}\\frac{q - q_o}{\\|q - q_o\\|}',
          display: true,
        }),
        Block.Paragraph({
          text: 'Potential fields are fast and smooth, but they are incomplete. A symmetric U-shaped barrier or a pair of closely spaced obstacles can balance the attractive pull against the repulsive push. Then $F(q) = 0$ away from $q_{goal}$, and gradient descent freezes in a local minimum (Lecture 6, p. 32). Wavefront BFS never stalls in that trap, because it floods $C_{free}$ backward from the goal with no local minima.',
        }),
        Block.Paragraph({
          text: 'In addition, neither potential fields nor grid paths respect the differential-drive velocity limits of Lecture 4 in real time. Fox, Burgard, and Thrun (1997) introduced the Dynamic Window Approach (DWA) to bridge global planning and physical wheel actuation (Lecture 6, pp. 44-46). DWA does not command arbitrary 2D forces. It searches directly inside the reachable $(v, \\omega)$ velocity window (up to $95\\text{ cm/s}$ and $\\pm 90^\\circ\\text{/s}$ on RHINO (Fox, Burgard & Thrun 1997)). It discards velocities that cannot brake before collision, and it maximizes a three-term objective over circular-arc rollouts:',
        }),
        Block.Math({
          tex: 'J(v, \\omega) = w_1\\,h(v, \\omega) + w_2\\,s(v, \\omega) + w_3\\,d(v, \\omega)',
          display: true,
        }),
        Block.Callout({
          tone: 'Note',
          title: 'Terms of DWA',
          text: 'The term $h(v,\\omega)$ measures target heading alignment. The term $s(v,\\omega)$ rewards forward speed. The term $d(v,\\omega)$ measures obstacle clearance along the predicted arc.',
        }),
        Block.Paragraph({
          text: 'Figure 2. A symmetric U-trap freezes potential-field gradient descent while Wavefront BFS finds the detour.',
        }),
        Block.Figure({
          figureId: 'canvas-pf',
          caption:
            'Left: Workspace comparison on identical obstacles. The vermilion trajectory follows $F = -\\nabla U$ and stalls at $F = 0$ inside the U-trap. The teal trajectory follows Wavefront BFS (Lecture 6, p. 22) around the barrier to $q_{goal}$. Shading shows $|\\nabla U|$ magnitude; contour lines show $U$ itself.',
          description:
            'Continuous tinted potential magnitude, contour lines, force arrows, obstacle trap, and two paths are shown on metric axes.',
        }),
        Block.Figure({
          figureId: 'canvas-dwa',
          caption:
            'Right: Dynamic Window Approach $(v, \\omega)$ velocity plane (modeled on Fox et al., 1997, Fig. 6.21) for the robot entering the gap. It shows admissible arcs (teal-cobalt heatmap of $J(v,\\omega)$), colliding velocities (vermilion), and the chosen $(v^*, \\omega^*)$ crosshair. Increasing $w_3$ shifts $(v^*, \\omega^*)$ away from obstacle boundaries.',
          description:
            'Continuous objective surface with labelled contours, admissible window, sampled candidates, and selected velocity.',
        }),
      ],
    },
    {
      id: 'limits-and-open-questions',
      title: 'Limits and open questions',
      blocks: [
        Block.Paragraph({
          text: 'Every kinematic and geometric model in this article relies on assumptions that break in unstructured terrain. First, the rolling and sliding constraints assume zero wheel slip on flat rigid floors. Wet tile, gravel, or steep slopes violate $v_y = 0$ and require dynamic models with tire-friction forces (Lecture 4, p. 13). Second, classical geometric planners treat any sensor return as an impassable obstacle. Kahn, Abbeel, and Levine (2021) demonstrated this with BADGR (cited in Lecture 6, p. 48). Purely geometric maps classify tall grass as a wall. They cannot distinguish smooth pavement from rough gravel without learning physical navigational affordances from experience.',
        }),
        Block.Paragraph({
          text: 'Third, both global planning and DWA assume that the robot already knows its pose $(x, y, \\theta)$ inside the map. That assumption is false in practice, because wheel encoders drift and range sensors carry noise. Removing the assumption of known pose is the subject of Article 2, Probabilistic Localisation.',
        }),
      ],
    },
    {
      id: 'references',
      title: 'References',
      blocks: [
        Block.List({
          ordered: true,
          items: [
            'Siegwart, R., Nourbakhsh, I. R., & Scaramuzza, D. (2011). Introduction to Autonomous Mobile Robots (2nd ed.). MIT Press. (Primary source for wheel taxonomy, rolling/sliding constraints, and map comparisons in Lectures 3, 4, and 6.)',
            'Siciliano, B., & Khatib, O. (Eds.). (2016). Springer Handbook of Robotics (2nd ed.). Springer. (Locomotion mechanisms and ICR geometry, Lectures 3 and 4.)',
            'Fox, D., Burgard, W., & Thrun, S. (1997). The dynamic window approach to collision avoidance. IEEE Robotics & Automation Magazine, 4(1), 23-33. (Lecture 6, p. 44.)',
            'Kahn, G., Abbeel, P., & Levine, S. (2021). BADGR: An autonomous self-supervised learning-based navigation system. IEEE Robotics and Automation Letters (RA-L), 6(2), 1312-1319. (Lecture 6, p. 48.)',
            'Han, S.-H., Choi, H.-J., Benz, P., & Loaiciga, J. (2018). Sensor-based mobile robot navigation via deep reinforcement learning. IEEE BigComp 2018, 147-154. (Lecture 6, p. 48.)',
          ],
        }),
      ],
    },
  ],
}
