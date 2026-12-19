using System;
using System.Runtime.InteropServices;
#if COMPOSITION
using System.Numerics;
using Windows.UI.Composition;
using Windows.UI.Composition.Desktop;
#endif

// The desktop blur itself needs a rounded mask. A Win32 region on the host
// window alone does not clip the system's rectangular acrylic backdrop.
internal sealed class GlassFrame : IDisposable {
    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h,int id,ref int value,int bytes);
    readonly IntPtr hwnd;
    public int Radius { get; private set; }
    public bool Enabled { get; private set; }

    int Attribute(int id,int value) {
        return DwmSetWindowAttribute(hwnd,id,ref value,sizeof(int));
    }
    public GlassFrame(IntPtr h) {
        hwnd=h;
        Attribute(34,-2); // DWMWA_COLOR_NONE. The glass has a single highlight in CSS.
#if COMPOSITION
        if(Environment.OSVersion.Version.Build>=22000) {
            try {
                Attach();
                Radius=28;
                Enabled=true;
                return;
            } catch(Exception e) {
                System.Diagnostics.Debug.WriteLine(e.Message);
                Dispose();
                Attribute(17,0);
            }
        }
#endif
        // Older Windows builds or machines without a composition device.
        Radius=Attribute(33,2)==0?8:0;
        Attribute(20,1);
        Enabled=Attribute(38,3)==0;
    }
#if COMPOSITION
    [ComImport,Guid("29E691FA-4567-4DCA-B319-D0F207EB6807"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IDesktopInterop {
        void CreateDesktopWindowTarget(IntPtr h,[MarshalAs(UnmanagedType.Bool)] bool top,out IntPtr target);
    }
    [StructLayout(LayoutKind.Sequential)] struct Options { public int size,thread,apartment; }
    [DllImport("CoreMessaging.dll")] static extern int CreateDispatcherQueueController(Options opt,out IntPtr handle);
    IntPtr queue;
    Compositor compositor;
    DesktopWindowTarget target;
    SpriteVisual backdrop, tint;
    CompositionRoundedRectangleGeometry outline;

    void Attach(){
        if(Windows.System.DispatcherQueue.GetForCurrentThread()==null) {
            var options=new Options{size=Marshal.SizeOf(typeof(Options)),thread=2,apartment=2};
            Marshal.ThrowExceptionForHR(CreateDispatcherQueueController(options,out queue));
        }
        Attribute(33,1);
        Marshal.ThrowExceptionForHR(Attribute(17,1)); // DWMWA_USE_HOSTBACKDROPBRUSH
        compositor=new Compositor();
        IntPtr p;
        ((IDesktopInterop)(object)compositor).CreateDesktopWindowTarget(hwnd,false,out p);
        try {target=(DesktopWindowTarget)Marshal.GetObjectForIUnknown(p);}
        finally {Marshal.Release(p);}
        backdrop=compositor.CreateSpriteVisual();
        backdrop.Brush=compositor.CreateHostBackdropBrush();
        outline=compositor.CreateRoundedRectangleGeometry();
        backdrop.Clip=compositor.CreateGeometricClip(outline);
        tint=compositor.CreateSpriteVisual();
        tint.Brush=compositor.CreateColorBrush(Windows.UI.Color.FromArgb(131,17,25,43));
        backdrop.Children.InsertAtTop(tint);
        target.Root=backdrop;
    }
#endif
    public void Resize(int width,int height,float scale) {
#if COMPOSITION
        if(outline==null||width<=0||height<=0)return;
        var size=new Vector2(width,height);
        backdrop.Size=tint.Size=outline.Size=size;
        outline.CornerRadius=new Vector2(Math.Min(Radius*scale,Math.Min(width,height)/2f));
#endif
    }
    public void Dispose(){
#if COMPOSITION
        if(target!=null){target.Root=null;target.Dispose();target=null;}
        if(tint!=null){tint.Dispose();tint=null;}
        if(backdrop!=null){backdrop.Dispose();backdrop=null;}
        if(outline!=null){outline.Dispose();outline=null;}
        if(compositor!=null){compositor.Dispose();compositor=null;}
        if(queue!=IntPtr.Zero){Marshal.Release(queue);queue=IntPtr.Zero;}
#endif
    }
}
