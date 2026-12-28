import { SplashOverlay } from '../landing/SplashOverlay';

// The boats and lighthouse glow for harbor-scene-splash.svg, shifted with
// the background (see Hero).
export function Boats() {
  return (
    <SplashOverlay className="-translate-x-[0.1vmax]">
      <defs>
        <radialGradient id="lighthouse-glow">
          <stop offset="0" stopColor="#fff6d6" stopOpacity="0.95" />
          <stop offset="0.2" stopColor="#fff0b8" stopOpacity="0.8" />
          <stop offset="0.5" stopColor="#ffe08a" stopOpacity="0.4" />
          <stop offset="1" stopColor="#ffe9a8" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Glow around the lighthouse lamp */}
      <circle
        className="lighthouse-glow"
        cx="1647"
        cy="787"
        r="170"
        fill="url(#lighthouse-glow)"
      />

      <g className="boat-drift">
        <g className="boat-bob" style={{ animationDelay: '-1.5s' }}>
          <path
            d="M1003.59 1390.32C1004.97 1386.93 1004.9 1385.33 1007.38 1383.65C1009.67 1386.46 1008.96 1386.11 1009.55 1390.35L1010.25 1397.53C1008.47 1398.18 1007.48 1398.48 1005.68 1398.99C1004.48 1396.62 1004.24 1396.29 1001.92 1395C1002.17 1393.94 1003.17 1391.46 1003.59 1390.32Z"
            fill="#DCAB80"
          />
          <path
            d="M1001.92 1395C1004.24 1396.29 1004.48 1396.62 1005.68 1398.99C1007.48 1398.48 1008.47 1398.18 1010.25 1397.53C1012.88 1397.5 1016.52 1397.53 1018.11 1399.7C1014.41 1402.97 1001.09 1404.32 996.547 1400.73L996.617 1398.68L1001.18 1397.41L1001.92 1395Z"
            fill="#C35935"
          />
        </g>
      </g>

      <g className="boat-sail">
        <g className="boat-bob" fill="#944927">
          <path d="M152.668 1406.69L155.175 1406.89C155.626 1409.68 153.095 1412.15 151.132 1414.26C141.459 1414.27 119.728 1413.68 111.231 1414.77C110.164 1412.56 108.204 1409.66 106.825 1407.45C112.572 1407.94 148.398 1408.21 152.668 1406.69Z" />
          <path d="M128.206 1379.09L130.649 1378.89C131.183 1384 130.212 1397.81 130.266 1403.95C125.296 1403.96 119.311 1404.48 114.896 1402.57C116.952 1400.38 121.092 1391.98 122.777 1388.86L128.206 1379.09Z" />
          <path d="M135.239 1378.09C137.522 1383.65 140.45 1388.05 143.572 1393.16C145.589 1397.31 146.813 1399.07 149.475 1402.87C145.113 1404.37 138.487 1403.89 133.647 1403.88C133.673 1397.48 133.077 1383.45 135.239 1378.09Z" />
        </g>

        {/* Reflection */}
        <g className="boat-reflection" fill="#CD6D40">
          <path d="M113.593 1421.91C116.477 1418.5 125.271 1419.7 129.979 1419.82C130.003 1425.72 131.037 1443.79 128.917 1447.84C124.636 1440.36 118.373 1428.61 113.593 1421.91Z" />
          <path d="M135.289 1445.14C133.512 1441.7 132.892 1425.92 132.55 1420.97C135.569 1419.1 146.407 1420 150.403 1420.19C145.2 1428.15 140.174 1436.93 135.289 1445.14Z" />
        </g>
      </g>
    </SplashOverlay>
  );
}
