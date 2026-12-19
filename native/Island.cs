using System;
using System.Diagnostics;
using System.Drawing;
using System.Windows.Forms;

internal sealed partial class Riyu {
    readonly Timer islandTimer=new Timer {Interval=15};
    readonly Stopwatch islandWatch=new Stopwatch();
    Rectangle desktopBounds,transitionFrom,transitionTo;
    Point? islandOrigin;
    bool pinned,peeking;
    int duration;
    static Rectangle Fit(Rectangle r,Rectangle area){
        r.Width=Math.Min(r.Width,area.Width);r.Height=Math.Min(r.Height,area.Height);
        r.X=Math.Max(area.Left,Math.Min(r.X,area.Right-r.Width));
        r.Y=Math.Max(area.Top,Math.Min(r.Y,area.Bottom-r.Height));
        return r;
    }
    Size ModeMinimum(){
        return folded?new Size((int)(310*scale),(int)(56*scale)):new Size((int)(361*scale),(int)(410*scale));
    }
    void SetIsland(bool enabled,bool preview,bool animate) {
        if(folded==enabled&&peeking==preview)return;
        if(enabled&&!folded){
            if(!islandTimer.Enabled)desktopBounds=Bounds;
            islandOrigin=new Point(Left+(Width-(int)(330*scale))/2,Top);
        }
        folded=enabled;
        peeking=enabled&&preview;
        if(!test)TopMost=enabled||pinned;
        MinimumSize=new Size(1,1);
        Rectangle target;
        if(folded){
            var anchor=islandOrigin.Value;
            target=Fit(new Rectangle(anchor,new Size((int)(330*scale),(int)((peeking?208:56)*scale))),
                       Screen.FromPoint(anchor).WorkingArea);
        } else {
            target=Fit(desktopBounds,Screen.FromRectangle(desktopBounds).WorkingArea);
            islandOrigin=null;
        }
        transitionFrom=Bounds;transitionTo=target;
        duration=animate&&Screen.FromRectangle(target).DeviceName==Screen.FromControl(this).DeviceName?(preview?165:205):0;
        islandWatch.Restart();
        if(duration==0)FinishTransition();
        else islandTimer.Start();
    }
    void IslandTick(object sender,EventArgs e) {
        double progress=islandWatch.Elapsed.TotalMilliseconds/Math.Max(1,duration);
        if(progress>=1){FinishTransition();return;}
        double t=1-Math.Pow(1-progress,3);
        Func<int,int,int> mix=(a,b)=>(int)Math.Round(a+(b-a)*t);
        var a0=transitionFrom;var a1=transitionTo;
        Bounds=new Rectangle(mix(a0.X,a1.X),mix(a0.Y,a1.Y),mix(a0.Width,a1.Width),mix(a0.Height,a1.Height));
    }
    void FinishTransition(){
        islandTimer.Stop();islandWatch.Stop();
        Bounds=transitionTo;
        MinimumSize=ModeMinimum();
        ResizeFrame();
    }
    void EndIslandDrag(){
        if(!folded||islandTimer.Enabled)return;
        islandOrigin=Location;
    }
}
