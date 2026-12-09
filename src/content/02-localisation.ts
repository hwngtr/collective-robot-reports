import { Block, type Article } from './types'

export const localisationArticle: Article = {
  slug: '02-probabilistic-localisation',
  title: 'Gaussian Filters Break When Pose Uncertainty Turns Non-Linear or Multimodal',
  subtitle: 'EKF, UKF and Monte Carlo localisation on the same pose estimate.',
  abstract:
    'The recursive Bayes filter unifies every localisation algorithm in mobile robotics. Locking the belief to one Gaussian breaks twice. First, curved planar motion bends uncertainty into a banana shape, and tangent-plane linearisation misestimates that shape. Second, identical doorways or a kidnapped robot split the belief across multiple hypotheses.',
  readMinutes: 12,
  sections: [
    {
      id: 'introduction',
      title: 'Introduction',
      blocks: [
        Block.Paragraph({
          text: 'No sensor reports ground truth. Sonar time-of-flight ($d = v_s t / 2$) suffers multipath reflections. Lidars ($d = ct/2$) shoot straight through glass doors (Lecture 2, p. 43). Wheel odometry accumulates drift with every turn. Random errors cannot be calibrated away. A mobile robot must therefore represent its pose as a probability distribution $bel(x_t)$, not as a single point (Lecture 2, p. 38; Lecture 7, p. 20).',
        }),
        Block.Callout({
          tone: 'Note',
          title: 'Map dictates state',
          text: 'In Lecture 5 (pp. 19-20), a floorplan takes about 3,000 cells ($50\\times 50\\text{ cm}$) as an occupancy grid $M_{oc}$. It takes about 100 lines as a feature map, or 18 nodes as a topological graph $M_T = (N,V,w)$. Metric maps define a continuous pose $(x,y,\\theta)$. Topological maps define discrete nodes.',
        }),
        Block.Paragraph({
          text: 'All four lectures in this arc (Lectures 2, 5, 7, 8) build on one recursive equation: the Bayes filter. Under the Markov assumption, the filter alternates two updates. The control update predicts, and it widens uncertainty as the robot moves. The measurement update corrects, and it sharpens uncertainty when observations arrive (Lecture 7, p. 24).',
        }),
        Block.Math({
          tex: '\\overline{bel}(x_t) = \\int p(x_t \\mid u_t, x_{t-1})\\,bel(x_{t-1})\\,dx_{t-1}, \\qquad bel(x_t) = \\eta\\,p(z_t \\mid x_t)\\,\\overline{bel}(x_t)',
          display: true,
        }),
        Block.Paragraph({
          text: 'This article tests the three canonical implementations of that integral: the Extended Kalman Filter (EKF), the Unscented Kalman Filter (UKF), and Monte Carlo Localisation (MCL). It uses the exact 1D three-door corridor and the 500-sample planar motion models from Lectures 7 and 8. The two figures below show where Gaussian approximations hold and where they collapse.',
        }),
      ],
    },
    {
      id: 'linear-gaussian-fusion',
      title:
        'Linear Gaussian fusion is exact, but curved planar motion bends Gaussians into bananas',
      blocks: [
        Block.Paragraph({
          text: 'If motion and measurement are linear, with additive zero-mean Gaussian noise ($x_t = A_t x_{t-1} + B_t u_t + \\varepsilon_t$ with $\\varepsilon_t \\sim \\mathcal{N}(0, R_t)$, and $z_t = C_t x_t + \\delta_t$ with $\\delta_t \\sim \\mathcal{N}(0, Q_t)$), the Bayes filter stays a closed-form Gaussian $\\mathcal{N}(\\mu_t, \\Sigma_t)$ and achieves minimum mean-squared error (Lecture 7, pp. 28-31).',
        }),
        Block.Math({
          tex: '\\bar{\\mu}_t = A_t\\mu_{t-1} + B_t u_t, \\qquad \\bar{\\Sigma}_t = A_t\\Sigma_{t-1}A_t^T + R_t',
          display: true,
        }),
        Block.Math({
          tex: 'K_t = \\bar{\\Sigma}_t C_t^T(C_t\\bar{\\Sigma}_t C_t^T + Q_t)^{-1}, \\qquad \\mu_t = \\bar{\\mu}_t + K_t(z_t - C_t\\bar{\\mu}_t), \\qquad \\Sigma_t = (I - K_t C_t)\\bar{\\Sigma}_t',
          display: true,
        }),
        Block.FormulaPlot({
          tex: 'p(z) = \\tfrac{1}{\\sqrt{2\\pi}}\\,e^{-z^2/2}',
          figureId: 'formula-gaussian',
          caption:
            'The Gaussian belief puts 68% of its mass within one sigma and 95% within two: the reason a Kalman covariance ellipse is readable at a glance.',
        }),
        Block.Paragraph({
          text: 'Real wheeled robots are non-linear because heading $\\theta$ enters through $\\cos\\theta$ and $\\sin\\theta$. The velocity motion model (Lecture 8, pp. 38-39; Thrun et al., 2005, Ch. 5) uses noisy controls $\\hat{v} = v + \\varepsilon_{\\alpha_1 v^2 + \\alpha_2\\omega^2}$ and $\\hat{\\omega} = \\omega + \\varepsilon_{\\alpha_3 v^2 + \\alpha_4\\omega^2}$. These controls propagate a robot along circular arcs:',
        }),
        Block.Math({
          tex: 'x\' = x - \\frac{\\hat{v}}{\\hat{\\omega}}\\sin\\theta + \\frac{\\hat{v}}{\\hat{\\omega}}\\sin(\\theta + \\hat{\\omega}\\Delta t), \\qquad y\' = y + \\frac{\\hat{v}}{\\hat{\\omega}}\\cos\\theta - \\frac{\\hat{v}}{\\hat{\\omega}}\\cos(\\theta + \\hat{\\omega}\\Delta t)',
          display: true,
        }),
        Block.FormulaPlot({
          tex: '\\frac{\\Delta x}{v\\Delta t} = \\frac{\\sin(\\omega\\Delta t)}{\\omega\\Delta t}',
          figureId: 'formula-arc',
          caption:
            'For a step taken along x, displacement per step is sinc of the turn angle: it equals the straight-line distance at zero turn rate and shortens as the robot arcs.',
        }),
        Block.Paragraph({
          text: 'The EKF forces this non-linearity into a local tangent plane. It uses the Jacobian $G_t = \\partial g/\\partial x$ at $\\mu_{t-1}$ (Lecture 7, pp. 36-38). The tangent plane ignores curvature. High angular uncertainty therefore makes the EKF mean overshoot outward along the straight chord. The true banana-shaped cloud curves inward instead. The UKF avoids derivatives. It propagates $2n+1$ deterministic sigma points $p_0 = \\mu$ and $p_i = \\mu \\pm (\\sqrt{(n+\\lambda)\\Sigma})_i$ through the true non-linear function $g$. It then recovers $\\mu\' = \\sum w_i^m g(p_i)$ and $\\Sigma\'$ (Lecture 7, p. 40).',
        }),
        Block.Figure({
          figureId: 'canvas-banana',
          caption:
            'Propagation of 500 velocity-model samples (slate dots, Lecture 8 Fig. 5.3) compared against EKF (vermilion dashed ellipse) and UKF (teal solid ellipse with sigma points). At small $\\sigma_\\theta$, EKF and UKF overlap. Heading uncertainty then grows into the banana regime. The EKF first-order Jacobian projects along a straight tangent line and overestimates forward reach. The $2n+1$ UKF sigma points capture the inward curvature of the true mean. Neither Gaussian ellipse can represent the curved non-Gaussian tail itself.',
          description:
            'At the peak bend, EKF overshoots the curved uncertainty while UKF sigma points track the banana mean. Metric plot of the true pose and Monte Carlo cloud with EKF and UKF means and 95% uncertainty ellipses.',
        }),
      ],
    },
    {
      id: 'particle-filters',
      title:
        'Particle filters solve global localisation and kidnapping by keeping multiple hypotheses alive',
      blocks: [
        Block.Paragraph({
          text: 'Even with exact non-linear propagation, a single Gaussian $\\mathcal{N}(\\mu_t, \\Sigma_t)$ can represent only one peak. Consider the flagship example from Prof. Ghofrani in Lecture 8 (pp. 23-24). A robot wakes up in a 1D corridor with three identical doors and no initial pose estimate. When its door sensor fires, the measurement likelihood $p(z_t \\mid x_t)$ has three equal peaks. A Kalman filter must average them into one broad Gaussian centered between doors. It then places peak probability where no door exists.',
        }),
        Block.Paragraph({
          text: 'Monte Carlo Localisation (MCL) replaces the parametric Gaussian with $n$ weighted particles $P_t = \\{(x_t^i, w_t^i)\\}_{i=1}^n$ (Lecture 8, pp. 20-28). Each cycle runs three steps:',
        }),
        Block.List({
          ordered: true,
          items: [
            'Motion prediction: sample each particle $x_{t+1}^i \\sim p(x_{t+1} \\mid x_t^i, u_t)$ through the noisy motion model.',
            'Measurement weighting: score each hypothesis by $w^i = p(z_{t+1} \\mid x_{t+1}^i, M)$.',
            'Importance resampling: draw $n$ particles with replacement, in proportion to normalized weights $w^i$. This prunes low-likelihood regions and concentrates particles around plausible doors.',
          ],
        }),
        Block.Callout({
          tone: 'Note',
          title: 'Adaptive particle count',
          text: 'In ROS AMCL, KLD-sampling by Dieter Fox (2003; Lecture 8, p. 31) bounds the Kullback-Leibler error $\\varepsilon$. It adapts $n = \\frac{1}{2\\varepsilon}\\chi^2_{k-1, 1-\\delta}$ to the number of occupied grid bins $k$. This gives thousands of particles during global search and hundreds once converged.',
        }),
        Block.Paragraph({
          text: 'Once all particles collapse onto the true door, a new failure mode appears: the kidnapped robot problem (Lecture 7, p. 21; Lecture 8, p. 30). If someone lifts the robot to a different corridor location, no particles remain at the new true pose. Resampling can then never recreate them. Injecting a small fraction of uniform random particles during resampling restores recovery. Ideally, the injection triggers when the average measurement likelihood drops.',
        }),
        Block.Figure({
          figureId: 'canvas-mcl',
          caption:
            '1D corridor with three identical doors at $x = 18, 42, 74\\text{ m}$ (modeled on Lecture 8, pp. 23-24). Cobalt bars show the MCL particle density. The vermilion curve shows a unimodal Kalman filter updated on the same door-sensor readings. Drag Step: Move + Sense down toward 0-2 to watch the initial door sense split the cloud across all three doors, then collapse onto the true door as the robot reaches x = 42 m. Restore 12 steps, set Kidnap robot to Yes, and compare recovery at 0% and 8% random particle injection: only the injected cloud relocates to the kidnapped pose.',
          description:
            'In a three-door corridor, MCL retains multimodal hypotheses and recovers from kidnapping while a Kalman filter fails. Corridor wall and doors above a particle belief histogram, true pose ring, and dashed Kalman estimate.',
        }),
      ],
    },
    {
      id: 'limits-and-open-questions',
      title: 'Limits and open questions',
      blocks: [
        Block.Paragraph({
          text: 'Particle filters lift the unimodal constraint, but they introduce two computational costs. First, sample complexity grows exponentially with state dimension (the curse of dimensionality). Full SLAM therefore factors maps out of the particle state instead of sampling joint robot-map vectors blindly. Second, systematic sensor errors and unmodelled dynamic obstacles can assign zero likelihood to the true pose. Examples are people walking past a lidar, and glass doors. Outliers must be explicitly filtered or modelled (Lecture 2, p. 43; Lecture 8, p. 32).',
        }),
        Block.Paragraph({
          text: 'In Part II of the course, the unit of analysis flips. One robot no longer estimates its own pose $(x, y, \\theta)$ from local sensor readings. A swarm of $N$ simple agents must estimate global properties of their environment. They must reach consensus from local neighborhood samples alone. Article 3, Micro-Macro Swarm Dynamics, covers that transition.',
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
            'Thrun, S., Burgard, W., & Fox, D. (2005). Probabilistic Robotics. MIT Press. (Primary source for Bayes filter, KF/EKF/UKF, MCL, and velocity/odometry motion models in Lectures 7 and 8.)',
            'Fox, D. (2003). Adapting the sample size in particle filters through KLD-sampling. The International Journal of Robotics Research, 22(12), 985-1003. (Lecture 8, p. 31.)',
            'Siegwart, R., Nourbakhsh, I. R., & Scaramuzza, D. (2011). Introduction to Autonomous Mobile Robots (2nd ed.). MIT Press. (Sensor taxonomy Table 5.1 and map comparison Fig. 5.10 in Lectures 2 and 5.)',
            'Gallego, G., Delbrück, T., Orchard, G., Bartolozzi, C., Taba, B., Censi, A., et al. (2022). Event-based vision: A survey. IEEE TPAMI, 44(1), 154-180. (Lecture 2, p. 29.)',
            'Naik, L., Blumenthal, S., Huebel, N., Bruyninckx, H., & Prassler, E. (2019). Semantic mapping extension for OpenStreetMap applied to indoor robot navigation. IEEE ICRA, 3839-3845. (Lecture 5, p. 21.)',
          ],
        }),
      ],
    },
  ],
}
