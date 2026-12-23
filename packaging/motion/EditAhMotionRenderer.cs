// EditAh! Motion Logo Renderer
// Concept: "Blade Slice & Magnetic Snap" - an editing-native logo reveal.
// A timeline playhead sweeps in, slices the icon, the halves snap back magnetically,
// the curled E draws itself, the play triangle pops, and the wordmark drops in with squash and stretch.
// Output: PNG frame sequence + synthesized WAV sound design (muxed by FFmpeg).
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Drawing.Text;
using System.IO;

class EditAhMotionRenderer
{
    static readonly Color OBS = Color.FromArgb(17, 19, 24);
    static readonly Color TAN = Color.FromArgb(255, 107, 26);
    static readonly Color CRM = Color.FromArgb(255, 253, 249);
    static readonly Color VIO = Color.FromArgb(109, 40, 217);
    static readonly Color AMB = Color.FromArgb(255, 183, 3);
    static readonly Color CLIP_GRAY = Color.FromArgb(58, 63, 76);

    // ---------- easing ----------
    static double Clamp01(double v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
    static double Prog(double t, double start, double dur) { return Clamp01((t - start) / dur); }
    static double EaseOutCubic(double p) { return 1 - Math.Pow(1 - p, 3); }
    static double EaseInCubic(double p) { return p * p * p; }
    static double EaseInOut(double p) { return p < 0.5 ? 4 * p * p * p : 1 - Math.Pow(-2 * p + 2, 3) / 2; }
    static double EaseOutBack(double p) { double c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.Pow(p - 1, 3) + c1 * Math.Pow(p - 1, 2); }
    static double EaseOutBackStrong(double p) { double c1 = 2.6, c3 = c1 + 1; return 1 + c3 * Math.Pow(p - 1, 3) + c1 * Math.Pow(p - 1, 2); }
    static double EaseOutBounce(double p)
    {
        double n1 = 7.5625, d1 = 2.75;
        if (p < 1 / d1) return n1 * p * p;
        if (p < 2 / d1) { p -= 1.5 / d1; return n1 * p * p + 0.75; }
        if (p < 2.5 / d1) { p -= 2.25 / d1; return n1 * p * p + 0.9375; }
        p -= 2.625 / d1; return n1 * p * p + 0.984375;
    }
    static int A(double a) { int v = (int)Math.Round(a * 255); return v < 0 ? 0 : (v > 255 ? 255 : v); }
    static Color WithA(Color c, double a) { return Color.FromArgb(A(a), c.R, c.G, c.B); }

    // ---------- layout ----------
    class Layout
    {
        public int W, H;
        public float S, IconX, IconY;
        public bool ShowWord;
        public float FontPx, WordX, Baseline;
        public float LaneX, LaneY, LaneW, LaneH;
        public double Duration;
        public double T0Word;
    }

    static FontFamily family;
    static float ascentPx, capH;
    static string word = "EditAh";
    static float[] adv;

    static void MeasureWord(float fontPx)
    {
        using (Bitmap tmp = new Bitmap(16, 16))
        using (Graphics g = Graphics.FromImage(tmp))
        using (Font f = new Font(family, fontPx, FontStyle.Bold, GraphicsUnit.Pixel))
        {
            g.TextRenderingHint = TextRenderingHint.AntiAlias;
            adv = new float[word.Length];
            for (int i = 0; i < word.Length; i++)
            {
                adv[i] = g.MeasureString(word[i].ToString(), f, PointF.Empty, StringFormat.GenericTypographic).Width - fontPx * 0.012f;
            }
        }
        ascentPx = fontPx * family.GetCellAscent(FontStyle.Bold) / family.GetEmHeight(FontStyle.Bold);
        using (GraphicsPath pe = new GraphicsPath())
        {
            pe.AddString("E", family, (int)FontStyle.Bold, fontPx, PointF.Empty, StringFormat.GenericTypographic);
            RectangleF b = pe.GetBounds();
            capH = ascentPx - b.Top;
        }
    }

    static float WordWidth() { float s = 0; for (int i = 0; i < adv.Length; i++) s += adv[i]; return s; }

    static Layout BuildLayout(string mode)
    {
        Layout L = new Layout();
        if (mode == "wide")
        {
            L.W = 1920; L.H = 1080; L.S = 300; L.ShowWord = true; L.FontPx = 196; L.Duration = 4.0;
            MeasureWord(L.FontPx);
            float k = L.FontPx / 94f;
            float bangW = 0.07f * L.FontPx + 40 * k;
            float gap = 52;
            float total = L.S + gap + WordWidth() + bangW;
            L.IconX = (L.W - total) / 2f;
            L.IconY = L.H * 0.43f - L.S / 2f;
            L.WordX = L.IconX + L.S + gap;
            L.Baseline = L.IconY + L.S / 2f + capH / 2f;
            L.LaneX = L.W * 0.12f; L.LaneW = L.W * 0.76f; L.LaneY = L.H * 0.80f; L.LaneH = 46;
        }
        else if (mode == "tall")
        {
            L.W = 1080; L.H = 1920; L.S = 440; L.ShowWord = true; L.FontPx = 206; L.Duration = 4.0;
            MeasureWord(L.FontPx);
            float k = L.FontPx / 94f;
            float bangW = 0.07f * L.FontPx + 40 * k;
            float total = WordWidth() + bangW;
            L.IconX = (L.W - L.S) / 2f;
            L.IconY = L.H * 0.38f - L.S / 2f;
            L.WordX = (L.W - total) / 2f;
            L.Baseline = L.IconY + L.S + 90 + capH;
            L.LaneX = L.W * 0.10f; L.LaneW = L.W * 0.80f; L.LaneY = L.H * 0.80f; L.LaneH = 52;
        }
        else
        {
            L.W = 1080; L.H = 1080; L.S = 470; L.ShowWord = false; L.FontPx = 0; L.Duration = 3.0;
            L.IconX = (L.W - L.S) / 2f;
            L.IconY = L.H * 0.45f - L.S / 2f;
            L.LaneX = L.W * 0.12f; L.LaneW = L.W * 0.76f; L.LaneY = L.H * 0.86f; L.LaneH = 40;
        }
        L.T0Word = 1.95;
        return L;
    }

    // ---------- shapes ----------
    static GraphicsPath Squircle(float x, float y, float size, float r)
    {
        GraphicsPath p = new GraphicsPath();
        float d = r * 2;
        p.AddArc(x, y, d, d, 180, 90);
        p.AddArc(x + size - d, y, d, d, 270, 90);
        p.AddArc(x + size - d, y + size - d, d, d, 0, 90);
        p.AddArc(x, y + size - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    static GraphicsPath RoundRect(float x, float y, float w, float h, float r)
    {
        GraphicsPath p = new GraphicsPath();
        r = Math.Min(r, Math.Min(w, h) / 2f);
        if (r < 0.5f) { p.AddRectangle(new RectangleF(x, y, w, h)); return p; }
        float d = r * 2;
        p.AddArc(x, y, d, d, 180, 90);
        p.AddArc(x + w - d, y, d, d, 270, 90);
        p.AddArc(x + w - d, y + h - d, d, d, 0, 90);
        p.AddArc(x, y + h - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    static PointF Bez(PointF a, PointF b, PointF c, PointF d, double t)
    {
        double u = 1 - t;
        double x = u * u * u * a.X + 3 * u * u * t * b.X + 3 * u * t * t * c.X + t * t * t * d.X;
        double y = u * u * u * a.Y + 3 * u * u * t * b.Y + 3 * u * t * t * c.Y + t * t * t * d.Y;
        return new PointF((float)x, (float)y);
    }

    static List<PointF> CurlPoints()
    {
        // M168 188 C168 140 130 120 100 136 C72 152 68 192 92 214 C106 227 124 224 128 210
        List<PointF> pts = new List<PointF>();
        PointF[][] segs = new PointF[][] {
            new PointF[] { new PointF(168,188), new PointF(168,140), new PointF(130,120), new PointF(100,136) },
            new PointF[] { new PointF(100,136), new PointF(72,152), new PointF(68,192), new PointF(92,214) },
            new PointF[] { new PointF(92,214), new PointF(106,227), new PointF(124,224), new PointF(128,210) }
        };
        for (int s = 0; s < segs.Length; s++)
        {
            for (int i = (s == 0 ? 0 : 1); i <= 40; i++)
            {
                pts.Add(Bez(segs[s][0], segs[s][1], segs[s][2], segs[s][3], i / 40.0));
            }
        }
        return pts;
    }

    static void DrawPartialPolyline(Graphics g, Pen pen, List<PointF> pts, double frac)
    {
        if (frac <= 0.001) return;
        double total = 0;
        double[] cum = new double[pts.Count];
        for (int i = 1; i < pts.Count; i++)
        {
            double dx = pts[i].X - pts[i - 1].X, dy = pts[i].Y - pts[i - 1].Y;
            total += Math.Sqrt(dx * dx + dy * dy);
            cum[i] = total;
        }
        double target = total * Clamp01(frac);
        List<PointF> outPts = new List<PointF>();
        outPts.Add(pts[0]);
        for (int i = 1; i < pts.Count; i++)
        {
            if (cum[i] <= target) { outPts.Add(pts[i]); continue; }
            double segLen = cum[i] - cum[i - 1];
            double f = segLen > 0 ? (target - cum[i - 1]) / segLen : 0;
            outPts.Add(new PointF((float)(pts[i - 1].X + (pts[i].X - pts[i - 1].X) * f), (float)(pts[i - 1].Y + (pts[i].Y - pts[i - 1].Y) * f)));
            break;
        }
        if (outPts.Count >= 2) g.DrawLines(pen, outPts.ToArray());
    }

    static void DrawPartialLine(Graphics g, Pen pen, float x1, float y1, float x2, float y2, double p)
    {
        if (p <= 0.001) return;
        float ex = (float)(x1 + (x2 - x1) * p), ey = (float)(y1 + (y2 - y1) * p);
        if (Math.Abs(ex - x1) < 0.01f && Math.Abs(ey - y1) < 0.01f) ex += 0.01f;
        g.DrawLine(pen, x1, y1, ex, ey);
    }

    static GraphicsPath TrianglePath()
    {
        // M324 176 L434 240 C448 248 448 268 434 276 L324 340 C310 348 292 338 292 322 V194 C292 178 310 168 324 176 Z
        GraphicsPath p = new GraphicsPath();
        p.AddLine(324, 176, 434, 240);
        p.AddBezier(434, 240, 448, 248, 448, 268, 434, 276);
        p.AddLine(434, 276, 324, 340);
        p.AddBezier(324, 340, 310, 348, 292, 338, 292, 322);
        p.AddLine(292, 322, 292, 194);
        p.AddBezier(292, 194, 292, 178, 310, 168, 324, 176);
        p.CloseFigure();
        return p;
    }

    static GraphicsPath BangBarPath()
    {
        // M6 12C6 6 11 1 17 1H27C33 1 38 6 38 12L32 54C31.3 59 27 62.5 22 62.5H21C16 62.5 11.7 59 11 54L6 12Z
        GraphicsPath p = new GraphicsPath();
        p.AddBezier(6, 12, 6, 6, 11, 1, 17, 1);
        p.AddLine(17, 1, 27, 1);
        p.AddBezier(27, 1, 33, 1, 38, 6, 38, 12);
        p.AddLine(38, 12, 32, 54);
        p.AddBezier(32, 54, 31.3f, 59, 27, 62.5f, 22, 62.5f);
        p.AddLine(22, 62.5f, 21, 62.5f);
        p.AddBezier(21, 62.5f, 16, 62.5f, 11.7f, 59, 11, 54);
        p.AddLine(11, 54, 6, 12);
        p.CloseFigure();
        return p;
    }

    // ---------- frame ----------
    static void RenderFrame(Graphics g, Layout L, double t)
    {
        g.SmoothingMode = SmoothingMode.AntiAlias;
        g.PixelOffsetMode = PixelOffsetMode.HighQuality;
        g.CompositingQuality = CompositingQuality.HighQuality;
        g.InterpolationMode = InterpolationMode.HighQualityBicubic;
        g.ResetTransform();

        // Background with soft vignette
        g.Clear(Color.FromArgb(11, 13, 17));
        using (GraphicsPath vp = new GraphicsPath())
        {
            float vw = L.W * 1.5f, vh = L.H * 1.5f;
            vp.AddEllipse(L.W / 2f - vw / 2f, L.H * 0.45f - vh / 2f, vw, vh);
            using (PathGradientBrush vb = new PathGradientBrush(vp))
            {
                vb.CenterColor = Color.FromArgb(24, 27, 34);
                vb.SurroundColors = new Color[] { Color.FromArgb(11, 13, 17) };
                vb.CenterPoint = new PointF(L.W / 2f, L.H * 0.45f);
                g.FillPath(vb, vp);
            }
        }

        float S = L.S;
        float icx = L.IconX + S / 2f, icy = L.IconY + S / 2f;

        // Screen shake on magnetic snap
        double snapT = 1.18;
        double shakeP = Prog(t, snapT, 0.16);
        float shakeX = 0, shakeY = 0;
        if (t >= snapT && shakeP < 1)
        {
            double amp = 7 * (1 - shakeP);
            shakeX = (float)(amp * Math.Sin(t * 170));
            shakeY = (float)(amp * Math.Cos(t * 210));
        }
        g.TranslateTransform(shakeX, shakeY);

        // ---- Timeline lane with clips ----
        double laneOut = EaseInCubic(Prog(t, 2.15, 0.4));
        double laneAlpha = (1 - laneOut) * EaseOutCubic(Prog(t, 0.0, 0.25));
        float laneDy = (float)(laneOut * 40);
        float cutFrac = (icx - L.LaneX) / L.LaneW;
        if (laneAlpha > 0.003)
        {
            float ly = L.LaneY + laneDy;
            using (GraphicsPath lane = RoundRect(L.LaneX - 10, ly - 10, L.LaneW + 20, L.LaneH + 20, 16))
            using (SolidBrush lb = new SolidBrush(WithA(Color.FromArgb(22, 25, 32), laneAlpha)))
            using (Pen lpen = new Pen(WithA(Color.FromArgb(39, 44, 54), laneAlpha), 2))
            {
                g.FillPath(lb, lane);
                g.DrawPath(lpen, lane);
            }

            // clip ranges
            List<double[]> clips = new List<double[]>();
            double c = cutFrac;
            double leftEnd = c - 0.18;
            if (leftEnd > 0.04) clips.Add(new double[] { 0, leftEnd, 0 });
            clips.Add(new double[] { Math.Max(0, c - 0.16), Math.Min(1, c + 0.18), 1 });
            double rStart = c + 0.20;
            if (rStart < 0.95)
            {
                double mid = rStart + (1 - rStart) / 2;
                if (mid - 0.01 - rStart > 0.04) { clips.Add(new double[] { rStart, mid - 0.01, 2 }); clips.Add(new double[] { mid + 0.01, 1, 3 }); }
                else clips.Add(new double[] { rStart, 1, 2 });
            }

            double cutOpen = EaseOutBack(Prog(t, 0.66, 0.3)) * 7;
            for (int i = 0; i < clips.Count; i++)
            {
                double inP = EaseOutBack(Prog(t, 0.04 + i * 0.07, 0.32));
                if (inP <= 0) continue;
                float x0 = (float)(L.LaneX + clips[i][0] * L.LaneW);
                float x1 = (float)(L.LaneX + clips[i][1] * L.LaneW);
                float slide = (float)((1 - inP) * 80);
                int kind = (int)clips[i][2];
                Color col = kind == 1 ? VIO : (kind == 2 ? AMB : CLIP_GRAY);
                double ca = laneAlpha * Clamp01(inP * 2);
                if (kind == 1 && t >= 0.66)
                {
                    float cx = icx;
                    DrawClip(g, x0 + slide, ly, (cx - (float)cutOpen) - x0, L.LaneH, col, ca);
                    DrawClip(g, cx + (float)cutOpen + slide, ly, x1 - cx - (float)cutOpen, L.LaneH, col, ca);
                }
                else
                {
                    DrawClip(g, x0 + slide, ly, x1 - x0, L.LaneH, col, ca);
                }
            }

            // Playhead sweep then laser blade
            double sweep = EaseInOut(Prog(t, 0.18, 0.46));
            double phAlpha = laneAlpha * (1 - Prog(t, 0.78, 0.25)) * Clamp01((t - 0.12) / 0.08);
            if (phAlpha > 0.003)
            {
                float phx = (float)(L.LaneX - 24 + (icx - (L.LaneX - 24)) * sweep);
                float laneTop = ly - 26;
                double laser = EaseOutCubic(Prog(t, 0.56, 0.1));
                float top = (float)(laneTop + ((L.IconY - 36) - laneTop) * laser);
                using (Pen ph = new Pen(WithA(TAN, phAlpha), 4))
                {
                    ph.StartCap = LineCap.Round; ph.EndCap = LineCap.Round;
                    g.DrawLine(ph, phx, top, phx, ly + L.LaneH + 12);
                }
                if (laser > 0.01)
                {
                    using (Pen glow = new Pen(WithA(TAN, phAlpha * 0.25 * laser), 14))
                    {
                        glow.StartCap = LineCap.Round; glow.EndCap = LineCap.Round;
                        g.DrawLine(glow, phx, top, phx, laneTop);
                    }
                }
                using (GraphicsPath head = new GraphicsPath())
                {
                    head.AddPolygon(new PointF[] { new PointF(phx - 13, laneTop - 14), new PointF(phx + 13, laneTop - 14), new PointF(phx + 13, laneTop - 2), new PointF(phx, laneTop + 10), new PointF(phx - 13, laneTop - 2) });
                    using (SolidBrush hb = new SolidBrush(WithA(TAN, phAlpha))) g.FillPath(hb, head);
                }
            }
        }

        // ---- Glow behind icon (after snap) ----
        double glowA = EaseOutCubic(Prog(t, snapT, 0.5)) * (0.85 + 0.15 * Math.Sin((t - snapT) * 3.2));
        if (glowA > 0.003)
        {
            float gr = S * 1.25f;
            using (GraphicsPath gp = new GraphicsPath())
            {
                gp.AddEllipse(icx - gr, icy - gr, gr * 2, gr * 2);
                using (PathGradientBrush gb = new PathGradientBrush(gp))
                {
                    gb.CenterColor = WithA(TAN, 0.22 * glowA);
                    gb.SurroundColors = new Color[] { Color.FromArgb(0, TAN) };
                    g.FillPath(gb, gp);
                }
            }
        }

        // ---- Icon: pop in, slice, magnetic snap ----
        double popIn = Prog(t, 0.14, 0.42);
        if (popIn > 0)
        {
            double sc = EaseOutBack(popIn);
            double sepOpen = EaseOutCubic(Prog(t, 0.66, 0.24));
            double sepClose = EaseInCubic(Prog(t, 0.92, snapT - 0.92));
            double sep = sepOpen * (1 - sepClose);
            double theta = -28 * Math.PI / 180;
            float dirX = (float)Math.Cos(theta), dirY = (float)Math.Sin(theta);
            float nX = -dirY, nY = dirX;
            float dist = (float)(S * 0.17 * sep);
            float rot = (float)(5 * sep);

            if (sep > 0.0005)
            {
                DrawIconHalf(g, L, sc, nX * dist, nY * dist, rot, dirX, dirY, nX, nY, true);
                DrawIconHalf(g, L, sc, -nX * dist, -nY * dist, -rot, dirX, dirY, nX, nY, false);
            }
            else
            {
                GraphicsState st = g.Save();
                g.TranslateTransform(icx, icy);
                g.ScaleTransform((float)sc, (float)sc);
                g.TranslateTransform(-S / 2f, -S / 2f);
                g.ScaleTransform(S / 512f, S / 512f);
                using (GraphicsPath sq = Squircle(0, 0, 512, 116))
                using (SolidBrush b = new SolidBrush(TAN)) g.FillPath(b, sq);
                DrawGlyph(g, t);
                g.Restore(st);
            }

            // Slice flash line
            double flash = Prog(t, 0.64, 0.2);
            if (flash > 0 && flash < 1)
            {
                double fa = Math.Sin(Math.PI * Math.Min(1, flash * 1.6)) * (1 - flash * 0.4);
                float len = S * 0.95f;
                using (Pen fp = new Pen(WithA(CRM, fa), (float)(7 * (1 - flash) + 1.5)))
                {
                    fp.StartCap = LineCap.Round; fp.EndCap = LineCap.Round;
                    g.DrawLine(fp, icx - dirX * len, icy - dirY * len, icx + dirX * len, icy + dirY * len);
                }
                using (Pen fg = new Pen(WithA(TAN, fa * 0.35), 22))
                {
                    fg.StartCap = LineCap.Round; fg.EndCap = LineCap.Round;
                    g.DrawLine(fg, icx - dirX * len * 0.8f, icy - dirY * len * 0.8f, icx + dirX * len * 0.8f, icy + dirY * len * 0.8f);
                }
            }
        }

        // ---- Shockwave squircle ring on snap ----
        double ring = Prog(t, snapT, 0.5);
        if (ring > 0 && ring < 1)
        {
            float e = (float)(S * 0.32 * EaseOutCubic(ring));
            float rs = S + e * 2;
            using (GraphicsPath rp = Squircle(L.IconX - e, L.IconY - e, rs, (116f / 512f) * rs))
            using (Pen rpn = new Pen(WithA(TAN, 0.75 * (1 - ring)), (float)(9 * (1 - ring) + 1)))
            {
                g.DrawPath(rpn, rp);
            }
            double ring2 = Prog(t, snapT + 0.08, 0.5);
            if (ring2 > 0 && ring2 < 1)
            {
                float e2 = (float)(S * 0.5 * EaseOutCubic(ring2));
                float rs2 = S + e2 * 2;
                using (GraphicsPath rp2 = Squircle(L.IconX - e2, L.IconY - e2, rs2, (116f / 512f) * rs2))
                using (Pen rpn2 = new Pen(WithA(CRM, 0.28 * (1 - ring2)), 2))
                {
                    g.DrawPath(rpn2, rp2);
                }
            }
        }

        // ---- Wordmark ----
        if (L.ShowWord) DrawWordmark(g, L, t);
    }

    static void DrawClip(Graphics g, float x, float y, float w, float h, Color col, double a)
    {
        if (w < 2 || a <= 0.003) return;
        using (GraphicsPath p = RoundRect(x, y, w, h, 9))
        using (SolidBrush b = new SolidBrush(WithA(col, a * 0.9)))
        {
            g.FillPath(b, p);
        }
        // faux waveform ticks
        using (Pen wp = new Pen(WithA(Color.White, a * 0.22), 2))
        {
            float mid = y + h / 2f;
            for (float xx = x + 10; xx < x + w - 8; xx += 9)
            {
                float amp = (float)((Math.Sin(xx * 0.091) * 0.5 + Math.Sin(xx * 0.037) * 0.5) * 0.5 + 0.5) * (h * 0.32f) + 2;
                g.DrawLine(wp, xx, mid - amp, xx, mid + amp);
            }
        }
    }

    static void DrawIconHalf(Graphics g, Layout L, double sc, float ox, float oy, float rotDeg, float dirX, float dirY, float nX, float nY, bool positiveSide)
    {
        float S = L.S;
        float icx = L.IconX + S / 2f, icy = L.IconY + S / 2f;
        GraphicsState st = g.Save();
        g.TranslateTransform(icx + ox, icy + oy);
        g.RotateTransform(rotDeg);
        g.ScaleTransform((float)sc, (float)sc);
        // local coords: icon centered at origin, units = px
        float big = S * 2;
        float sgn = positiveSide ? 1 : -1;
        using (GraphicsPath half = new GraphicsPath())
        {
            half.AddPolygon(new PointF[] {
                new PointF(-dirX * big, -dirY * big),
                new PointF(dirX * big, dirY * big),
                new PointF(dirX * big + nX * big * sgn, dirY * big + nY * big * sgn),
                new PointF(-dirX * big + nX * big * sgn, -dirY * big + nY * big * sgn)
            });
            g.SetClip(half);
        }
        using (GraphicsPath sq = Squircle(-S / 2f, -S / 2f, S, S * 116f / 512f))
        using (SolidBrush b = new SolidBrush(TAN))
        {
            g.FillPath(b, sq);
        }
        // cut edge highlight
        using (Pen edge = new Pen(Color.FromArgb(90, 255, 253, 249), 3))
        {
            g.DrawLine(edge, -dirX * S, -dirY * S, dirX * S, dirY * S);
        }
        g.ResetClip();
        g.Restore(st);
    }

    static List<PointF> curl;
    static GraphicsPath tri;

    static void DrawGlyph(Graphics g, double t)
    {
        // Coordinates in 512 icon units
        using (Pen p58 = new Pen(CRM, 58))
        using (Pen p52 = new Pen(CRM, 52))
        using (Pen p34 = new Pen(CRM, 34))
        {
            Pen[] pens = new Pen[] { p58, p52, p34 };
            for (int i = 0; i < pens.Length; i++) { pens[i].StartCap = LineCap.Round; pens[i].EndCap = LineCap.Round; pens[i].LineJoin = LineJoin.Round; }

            DrawPartialLine(g, p58, 162, 152, 162, 358, EaseOutCubic(Prog(t, 1.22, 0.22)));
            DrawPartialLine(g, p58, 162, 152, 268, 152, EaseOutCubic(Prog(t, 1.32, 0.2)));
            DrawPartialLine(g, p52, 162, 254, 242, 254, EaseOutCubic(Prog(t, 1.40, 0.18)));
            DrawPartialLine(g, p58, 162, 358, 274, 358, EaseOutCubic(Prog(t, 1.46, 0.2)));
            DrawPartialPolyline(g, p34, curl, EaseInOut(Prog(t, 1.50, 0.3)));
        }

        double tp = Prog(t, 1.62, 0.38);
        if (tp > 0)
        {
            double s = EaseOutBackStrong(tp);
            double rot = -24 * (1 - EaseOutCubic(tp));
            GraphicsState st = g.Save();
            g.TranslateTransform(362, 258);
            g.RotateTransform((float)rot);
            g.ScaleTransform((float)s, (float)s);
            g.TranslateTransform(-362, -258);
            using (SolidBrush b = new SolidBrush(CRM)) g.FillPath(b, tri);
            g.Restore(st);
        }
    }

    static void DrawWordmark(Graphics g, Layout L, double t)
    {
        float f = L.FontPx;
        float x = L.WordX;
        float ax = 0, hEnd = 0;
        for (int i = 0; i < word.Length; i++)
        {
            double t0 = L.T0Word + i * 0.075;
            double p = Prog(t, t0, 0.5);
            if (i == 4) ax = x;
            if (p > 0)
            {
                double yOff = -f * 0.62 * (1 - EaseOutBack(p));
                double q = Prog(t, t0 + 0.2, 0.24);
                double pulse = Math.Sin(Math.PI * q);
                double sy = 1 - 0.15 * pulse, sx = 1 + 0.10 * pulse;
                if (p < 0.35) { double st = 1 - p / 0.35; sy += 0.12 * st; sx -= 0.06 * st; }
                double alpha = Clamp01(p * 4);
                using (GraphicsPath lp = new GraphicsPath())
                {
                    lp.AddString(word[i].ToString(), family, (int)FontStyle.Bold, f, PointF.Empty, StringFormat.GenericTypographic);
                    using (Matrix m = new Matrix())
                    {
                        m.Translate(x + adv[i] / 2f, (float)(L.Baseline + yOff));
                        m.Scale((float)sx, (float)sy);
                        m.Translate(-adv[i] / 2f, -ascentPx);
                        lp.Transform(m);
                    }
                    using (SolidBrush b = new SolidBrush(WithA(CRM, alpha))) g.FillPath(b, lp);
                }
            }
            x += adv[i];
            if (i == 5) hEnd = x;
        }

        // Swoosh under "Ah"
        double sw = EaseInOut(Prog(t, 2.45, 0.36));
        if (sw > 0)
        {
            float Lw = (hEnd - ax) + f * 0.04f;
            float by = L.Baseline + f * 0.13f;
            PointF P0 = new PointF(ax + f * 0.02f, by), P1 = new PointF(ax + Lw * 0.33f, by + f * 0.25f), P2 = new PointF(ax + Lw * 0.8f, by + f * 0.25f), P3 = new PointF(ax + Lw, by - f * 0.03f);
            List<PointF> pts = new List<PointF>();
            for (int i = 0; i <= 48; i++) pts.Add(Bez(P0, P1, P2, P3, i / 48.0));
            using (Pen sp = new Pen(TAN, f * 0.115f))
            {
                sp.StartCap = LineCap.Round; sp.EndCap = LineCap.Round; sp.LineJoin = LineJoin.Round;
                DrawPartialPolyline(g, sp, pts, sw);
            }
        }

        // "!" bang: drop, bounce, tilt; dot pops
        float k = f / 94f;
        float bx = hEnd + f * 0.05f;
        float bTop = L.Baseline - 76 * k;
        double bp = Prog(t, 2.5, 0.55);
        if (bp > 0)
        {
            double fall = EaseOutBounce(bp);
            float dy = (float)(-f * 1.1 * (1 - fall));
            double rot = -22 + 29 * EaseOutBack(Prog(t, 2.62, 0.4));
            GraphicsState st = g.Save();
            g.TranslateTransform(bx, bTop + dy);
            g.ScaleTransform(k, k);
            g.TranslateTransform(20, 44);
            g.RotateTransform((float)rot);
            g.TranslateTransform(-20, -44);
            using (GraphicsPath bar = BangBarPath())
            using (SolidBrush b = new SolidBrush(WithA(TAN, Clamp01(bp * 5)))) g.FillPath(b, bar);
            double dp = Prog(t, 2.86, 0.3);
            if (dp > 0)
            {
                float r = (float)(10.5 * EaseOutBackStrong(dp));
                using (SolidBrush db = new SolidBrush(CRM)) g.FillEllipse(db, 21 - r, 79 - r, r * 2, r * 2);
            }
            g.Restore(st);
        }
    }

    // ---------- audio ----------
    static void Tone(double[] L, double[] R, int sr, double start, double dur, double amp, double pan, Func<double, double> wave)
    {
        int s0 = (int)(start * sr);
        int n = (int)(dur * sr);
        double gl = Math.Cos((pan + 1) * Math.PI / 4), gr = Math.Sin((pan + 1) * Math.PI / 4);
        for (int i = 0; i < n; i++)
        {
            int idx = s0 + i;
            if (idx < 0 || idx >= L.Length) continue;
            double v = wave(i / (double)sr) * amp;
            L[idx] += v * gl * 1.414;
            R[idx] += v * gr * 1.414;
        }
    }

    static void WriteAudio(string path, Layout layout)
    {
        int sr = 48000;
        int n = (int)(layout.Duration * sr);
        double[] L = new double[n], R = new double[n];
        Random rng = new Random(7);
        double[] noise = new double[sr * 2];
        for (int i = 0; i < noise.Length; i++) noise[i] = rng.NextDouble() * 2 - 1;

        // clip ticks
        for (int i = 0; i < 4; i++)
        {
            double f0 = 1500 + i * 220;
            Tone(L, R, sr, 0.06 + i * 0.07, 0.08, 0.16, -0.5 + i * 0.33, delegate (double x) { return Math.Sin(2 * Math.PI * f0 * x) * Math.Exp(-x * 70); });
        }
        // playhead sweep whoosh (lowpassed noise rising)
        {
            double lp = 0; int s0 = (int)(0.18 * sr), len = (int)(0.48 * sr);
            for (int i = 0; i < len && s0 + i < n; i++)
            {
                double p = i / (double)len;
                double a = 0.02 + 0.25 * p * p;
                lp += a * (noise[i % noise.Length] - lp);
                double env = Math.Sin(Math.PI * Math.Min(1, p * 1.05)) * 0.22;
                double pan = -0.7 + 1.2 * p;
                L[s0 + i] += lp * env * (1 - pan) * 0.9;
                R[s0 + i] += lp * env * (1 + pan) * 0.9;
            }
        }
        // blade shing
        Tone(L, R, sr, 0.66, 0.5, 0.15, 0, delegate (double x) { return (Math.Sin(2 * Math.PI * 3200 * x) + 0.6 * Math.Sin(2 * Math.PI * 4730 * x) + 0.3 * Math.Sin(2 * Math.PI * 6120 * x)) * Math.Exp(-x * 11); });
        Tone(L, R, sr, 0.655, 0.06, 0.3, 0, delegate (double x) { return noise[(int)(x * sr) % noise.Length] * Math.Exp(-x * 60); });
        // magnetic pull riser
        Tone(L, R, sr, 0.92, 0.26, 0.12, 0, delegate (double x) { double p = x / 0.26; return Math.Sin(2 * Math.PI * (180 + 900 * p * p) * x) * p * p; });
        // snap thud + click
        Tone(L, R, sr, 1.18, 0.6, 0.55, 0, delegate (double x) { return Math.Sin(2 * Math.PI * (52 + 120 * Math.Exp(-x * 9)) * x) * Math.Exp(-x * 7.5); });
        Tone(L, R, sr, 1.18, 0.03, 0.35, 0, delegate (double x) { return noise[(int)(x * sr) % noise.Length] * Math.Exp(-x * 140); });
        // glyph strokes
        double[] gt = new double[] { 1.22, 1.32, 1.40, 1.46, 1.50 };
        for (int i = 0; i < gt.Length; i++)
        {
            double f0 = 700 + i * 140;
            Tone(L, R, sr, gt[i], 0.12, 0.08, -0.3 + i * 0.15, delegate (double x) { return Math.Sin(2 * Math.PI * f0 * x) * Math.Exp(-x * 40); });
        }
        // triangle pop
        Tone(L, R, sr, 1.62, 0.35, 0.24, 0.15, delegate (double x) { return Math.Sin(2 * Math.PI * (520 + 700 * Math.Exp(-x * 28)) * x) * Math.Exp(-x * 12); });

        double chordAt = 2.0;
        if (layout.ShowWord)
        {
            double[] notes = new double[] { 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5 };
            for (int i = 0; i < 6; i++)
            {
                double f0 = notes[i];
                Tone(L, R, sr, layout.T0Word + i * 0.075 + 0.2, 0.5, 0.12, -0.6 + i * 0.24, delegate (double x) { return (Math.Sin(2 * Math.PI * f0 * x) + 0.35 * Math.Sin(2 * Math.PI * f0 * 2 * x)) * Math.Exp(-x * 9); });
            }
            // swoosh
            Tone(L, R, sr, 2.45, 0.36, 0.08, 0.3, delegate (double x) { double p = x / 0.36; return Math.Sin(2 * Math.PI * (400 + 1100 * p) * x) * Math.Sin(Math.PI * p); });
            // bang land + dot pop
            Tone(L, R, sr, 2.5 + 0.55 * 0.36, 0.3, 0.3, 0.5, delegate (double x) { return Math.Sin(2 * Math.PI * (120 + 80 * Math.Exp(-x * 20)) * x) * Math.Exp(-x * 13); });
            Tone(L, R, sr, 2.86, 0.25, 0.16, 0.5, delegate (double x) { return Math.Sin(2 * Math.PI * (1300 + 900 * Math.Exp(-x * 35)) * x) * Math.Exp(-x * 20); });
            chordAt = 2.9;
        }
        // warm resolve chord
        double[] chord = new double[] { 261.63, 329.63, 392.0, 523.25 };
        double chordDur = layout.Duration - chordAt;
        for (int i = 0; i < chord.Length; i++)
        {
            double f0 = chord[i];
            Tone(L, R, sr, chordAt, chordDur, 0.055, -0.4 + i * 0.27, delegate (double x) {
                double env = Math.Min(1, x / 0.06) * Math.Exp(-x * 1.4);
                double fadeOut = Clamp01((chordDur - x) / 0.35);
                return (Math.Sin(2 * Math.PI * f0 * x) + 0.25 * Math.Sin(2 * Math.PI * f0 * 2.003 * x)) * env * fadeOut;
            });
        }

        // normalize to -1 dBFS
        double peak = 1e-9;
        for (int i = 0; i < n; i++) { peak = Math.Max(peak, Math.Abs(L[i])); peak = Math.Max(peak, Math.Abs(R[i])); }
        double gain = 0.89 / peak;

        using (FileStream fs = new FileStream(path, FileMode.Create))
        using (BinaryWriter w = new BinaryWriter(fs))
        {
            int dataBytes = n * 4;
            w.Write(new char[] { 'R', 'I', 'F', 'F' }); w.Write(36 + dataBytes);
            w.Write(new char[] { 'W', 'A', 'V', 'E' });
            w.Write(new char[] { 'f', 'm', 't', ' ' }); w.Write(16); w.Write((short)1); w.Write((short)2);
            w.Write(sr); w.Write(sr * 4); w.Write((short)4); w.Write((short)16);
            w.Write(new char[] { 'd', 'a', 't', 'a' }); w.Write(dataBytes);
            for (int i = 0; i < n; i++)
            {
                w.Write((short)Math.Max(-32767, Math.Min(32767, L[i] * gain * 32767)));
                w.Write((short)Math.Max(-32767, Math.Min(32767, R[i] * gain * 32767)));
            }
        }
    }

    static int Main(string[] args)
    {
        if (args.Length < 3)
        {
            Console.WriteLine("usage: EditAhMotionRenderer <wide|tall|square> <outDir> <fontFile> [fps]");
            return 1;
        }
        string mode = args[0];
        string outDir = args[1];
        string fontFile = args[2];
        int fps = args.Length > 3 ? int.Parse(args[3]) : 60;

        PrivateFontCollection pfc = new PrivateFontCollection();
        if (File.Exists(fontFile)) { pfc.AddFontFile(fontFile); family = pfc.Families[0]; }
        else family = new FontFamily("Segoe UI");

        curl = CurlPoints();
        tri = TrianglePath();

        Layout L = BuildLayout(mode);
        Directory.CreateDirectory(outDir);
        int frames = (int)Math.Round(L.Duration * fps);
        using (Bitmap bmp = new Bitmap(L.W, L.H, PixelFormat.Format32bppArgb))
        using (Graphics g = Graphics.FromImage(bmp))
        {
            for (int f = 0; f < frames; f++)
            {
                double t = f / (double)fps;
                RenderFrame(g, L, t);
                bmp.Save(Path.Combine(outDir, string.Format("f{0:D4}.png", f)), ImageFormat.Png);
            }
        }
        WriteAudio(Path.Combine(outDir, "audio.wav"), L);
        Console.WriteLine("FRAMES " + frames + " " + L.W + "x" + L.H + " dur=" + L.Duration + "s font=" + family.Name);
        return 0;
    }
}
