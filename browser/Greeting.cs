using System.Diagnostics;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;

namespace LumaBrowser;
sealed partial class Browser
{
    Greeting? cover;
    async Task WaitForPaint(Greeting greeting)
    {
        // A minimized WebView can suspend animation frames after the UI is ready.
        await Task.Delay(3500);
        if(!exiting&&cover==greeting)greeting.Ready();
    }
    void ShowGreeting(bool preview)
    {
        if(cover!=null||(!preview&&!prefs.On("welcome",true))) return;
        cover=new Greeting(prefs,preview){Bounds=ClientRectangle};
        if(!preview)cover.FirstFrame+=()=>StartupLog("greeting painted");
        cover.Finished+=()=>{
            var old=cover;
            cover=null;
            old?.Dispose();
            if(!exiting)StartupLog(preview?"preview finished":"interface revealed");
        };
        Controls.Add(cover);
        cover.BringToFront();
        if(preview)cover.Focus();
    }
}

// This surface exists before WebView2 starts. Cache the scenery, repaint just the mark.
sealed class Greeting : Control
{
    static readonly string[] Art=["dusk","stag","bay","blossom","coast","midnight","aurora","midnight","aurora","dusk"];
    static readonly string[] Accents=["#ffb797","#bae5ff","#98ffcd","#ffc4df","#ffbb78","#83bfff","#70ffcc","#ff52e5","#3ef5a8","#9ab4ff"];
    readonly System.Windows.Forms.Timer tick=new(){Interval=16};
    readonly Stopwatch age=new();
    readonly int scene;
    readonly bool motion,preview;
    readonly Color tint;
    Bitmap? landscape;
    bool complete,skipped;
    float size;
    PointF origin;
    public event Action? Finished;
    public event Action? FirstFrame;
    public Greeting(Prefs p,bool replay)
    {
        preview=replay;complete=preview;
        scene=Math.Clamp(p.Number("theme",0),0,Art.Length-1);
        if(p.options is {} opts && opts.TryGetProperty("scene",out var bg) &&
           bg.ValueKind==System.Text.Json.JsonValueKind.String && Array.IndexOf(Art,bg.GetString()) is int index && index>=0)
            scene=index;
        motion=p.On("motion",true)&&!p.On("eco")&&SystemInformation.IsMenuAnimationEnabled;
        tint=ColorTranslator.FromHtml(Accents[scene]);
        SetStyle(ControlStyles.Opaque|ControlStyles.UserPaint|ControlStyles.AllPaintingInWmPaint|ControlStyles.ResizeRedraw,true);
        BackColor=Color.FromArgb(11,21,36);
        tick.Tick+=(_,_)=>Advance();
        MouseDown+=(_,_)=>Skip();
        KeyDown+=(_,_)=>Skip();
    }
    public void Ready(){complete=true;Advance();}
    public void Skip(){skipped=true;Advance();}
    void Advance()
    {
        if(IsDisposed||!age.IsRunning)return;
        long ms=age.ElapsedMilliseconds;
        if(complete && (skipped || ms>=(preview?1320:motion?740:340))){
            tick.Stop();Finished?.Invoke();return;
        }
        if(ms<=730&&motion&&!skipped){
            int r=(int)Math.Ceiling(size*.82f);
            Invalidate(new Rectangle((int)origin.X-r,(int)origin.Y-r,r*2,r*2));
        }else tick.Interval=80;
    }
    void BuildBackdrop()
    {
        landscape?.Dispose();
        landscape=new Bitmap(Width,Height,PixelFormat.Format32bppPArgb);
        using var g=Graphics.FromImage(landscape);
        using var source=Program.Resource(Art[scene]+".jpg");
        using var photo=Image.FromStream(source);
        float scale=Math.Max((float)Width/photo.Width,(float)Height/photo.Height);
        float w=photo.Width*scale,h=photo.Height*scale;
        g.DrawImage(photo,(Width-w)/2,(Height-h)/2,w,h);
        using var shade=new LinearGradientBrush(ClientRectangle,Color.FromArgb(133,3,10,26),Color.FromArgb(180,3,9,24),90f);
        g.FillRectangle(shade,ClientRectangle);
        size=Math.Clamp(Height*.12f,56,128);
        origin=new PointF(Width*.5f,Height*.5f-size*.84f);
        using var name=new Font("Segoe UI",size*.68f,FontStyle.Bold,GraphicsUnit.Pixel);
        using var label=new Font("Segoe UI",size*.21f,FontStyle.Regular,GraphicsUnit.Pixel);
        using var center=new StringFormat{Alignment=StringAlignment.Center,LineAlignment=StringAlignment.Center};
        g.TextRenderingHint=System.Drawing.Text.TextRenderingHint.AntiAliasGridFit;
        g.DrawString("Luma Browser",name,Brushes.White,origin.X,origin.Y+size*1.12f,center);
        string greeting=DateTime.Now.Hour switch{<5=>"Доброй ночи",<12=>"Доброе утро",<18=>"Добрый день",<23=>"Добрый вечер",_=>"Доброй ночи"};
        float line=origin.Y+size*1.82f;
        g.DrawString(greeting,label,Brushes.White,origin.X,line,center);
        using var pen=new Pen(tint,1.5f);
        foreach(int sign in new[]{-1,1})g.DrawLine(pen,origin.X+sign*size*1.05f,line,origin.X+sign*size*1.52f,line);
    }
    protected override void OnPaint(PaintEventArgs e)
    {
        if(Width<1||Height<1)return;
        if(landscape==null||landscape.Size!=Size)BuildBackdrop();
        if(!age.IsRunning){age.Start();tick.Start();}
        var clip=Rectangle.Intersect(e.ClipRectangle,ClientRectangle);
        if(clip.IsEmpty)return;
        using var frame=BufferedGraphicsManager.Current.Allocate(e.Graphics,clip);
        var g=frame.Graphics;
        g.DrawImage(landscape!,clip,clip,GraphicsUnit.Pixel);
        g.SmoothingMode=SmoothingMode.AntiAlias;
        g.TranslateTransform(origin.X,origin.Y);g.ScaleTransform(size/100,size/100);
        using (var haloPath = new GraphicsPath())
        {
            haloPath.AddEllipse(-58, -58, 116, 116);
            using var halo = new PathGradientBrush(haloPath)
            {
                CenterColor = Color.FromArgb(95, tint),
                SurroundColors = [Color.FromArgb(0, tint)]
            };
            g.FillPath(halo, haloPath);
        }
        using var ray=new GraphicsPath();
        ray.AddBezier(0,-52,7,-19,17,-9,0,0);
        ray.AddBezier(0,0,-17,-9,-7,-19,0,-52);
        using var color=new LinearGradientBrush(new Point(0,-52),new Point(0,0),Color.White,tint);
        for(int i=0;i<4;i++){
            float t=motion&&!skipped?Math.Clamp((age.ElapsedMilliseconds-i*53)/465f,0,1):1;
            float k=1-(1-t)*(1-t)*(1-t);
            var state=g.Save();
            g.RotateTransform(90*i-22*(1-k));
            g.ScaleTransform(.25f+.75f*k,.25f+.75f*k);
            g.FillPath(color,ray);
            g.Restore(state);
        }
        using var core=new SolidBrush(Color.FromArgb(245,255,255,255));
        g.FillPolygon(core,[new PointF(0,-12),new PointF(12,0),new PointF(0,12),new PointF(-12,0)]);
        frame.Render(e.Graphics);
        FirstFrame?.Invoke();
        FirstFrame=null;
    }
    protected override void Dispose(bool disposing)
    {
        if(disposing){tick.Dispose();landscape?.Dispose();}
        base.Dispose(disposing);
    }
}

