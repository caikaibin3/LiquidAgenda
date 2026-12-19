#if COMPOSITION
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using Windows.AI.MachineLearning;

// PP-OCRv4 on the OS-provided CPU runtime. Recognition never leaves this process.
internal static class LocalOcr {
    [ComImport,Guid("5B0D3235-4DBA-4D44-865E-8F1D0E4FD04D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface BufferAccess { void GetBuffer(out IntPtr ptr,out uint capacity); }

    sealed class Network : IDisposable {
        readonly LearningModel model;
        readonly LearningModelSession session;
        readonly string input, output;
        public readonly string[] alphabet;
        public Network(string kind){
            string path=Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"models",kind+".onnx");
            model=LearningModel.LoadFromFilePath(path);
            input=model.InputFeatures.First().Name;
            output=model.OutputFeatures.First().Name;
            if(kind=="rec")alphabet=model.Metadata["character"].Split('\n').Concat(new[]{" "}).ToArray();
            session=new LearningModelSession(model,new LearningModelDevice(LearningModelDeviceKind.Cpu));
        }
        public void Dispose(){session.Dispose();model.Dispose();}
        public float[] Run(float[] data,int width,int height,int count){
            var b=new LearningModelBinding(session);
            using(var feed=TensorFloat.CreateFromArray(new long[]{count,3,height,width},data)){
                b.Bind(input,feed);
                using(var result=(TensorFloat)session.Evaluate(b,"").Outputs[output]){
                    using(var mem=result.CreateReference()){
                        IntPtr ptr;uint size;
                        ((BufferAccess)(object)mem).GetBuffer(out ptr,out size);
                        int n=checked((int)result.Shape.Aggregate(1L,(x,y)=>x*y));
                        if(n>size/4)throw new InvalidDataException("Incomplete tensor");
                        var values=new float[n];
                        Marshal.Copy(ptr,values,0,n);
                        return values;
                    }
                }
            }
        }
    }
    static void Sample(Bitmap src,Rectangle area,int w,int h,int pitch,float[] dest,int start,bool detect){
        using(var bmp=new Bitmap(w,h,PixelFormat.Format32bppArgb)){
            using(var g=Graphics.FromImage(bmp)){
                g.Clear(Color.White);
                g.PixelOffsetMode=PixelOffsetMode.Half;
                g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                g.DrawImage(src,new Rectangle(0,0,w,h),area,GraphicsUnit.Pixel);
            }
            var bits=bmp.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
            var pixels=new byte[bits.Stride*h];
            Marshal.Copy(bits.Scan0,pixels,0,pixels.Length);
            bmp.UnlockBits(bits);
            float[] mean=detect?new[]{.485f,.456f,.406f}:new[]{.5f,.5f,.5f};
            float[] std=detect?new[]{.229f,.224f,.225f}:new[]{.5f,.5f,.5f};
            for(int c=0;c<3;c++){
                int pos=start+c*h*pitch;
                for(int y=0;y<h;y++,pos+=pitch)for(int x=0;x<w;x++)
                    dest[pos+x]=(pixels[4*(y*w+x)+c]/255f-mean[c])/std[c];
            }
        }
    }
    // Threshold the detection map, join each connected text region, then undo
    // the detector's inward margin before sampling the original image.
    static List<Rectangle> Locate(Bitmap src,Network model){
        double scale=Math.Min(2.6,1312.0/Math.Max(src.Width,src.Height));
        int w=32*Math.Max(1,(int)Math.Round(src.Width*scale/32));
        int h=32*Math.Max(1,(int)Math.Round(src.Height*scale/32));
        var data=new float[3*w*h];
        var bounds=new Rectangle(0,0,src.Width,src.Height);
        Sample(src,bounds,w,h,w,data,0,true);
        float[] scores=model.Run(data,w,h,1);
        var regions=new List<Rectangle>();
        var todo=new int[w*h];
        const float threshold=.30f;
        for(int i=0;i<w*h;i++){
            if(scores[i]<threshold)continue;
            int x0=i%w,x1=x0,y0=i/w,y1=y0,tail=1;
            float confidence=scores[i];
            todo[0]=i;scores[i]=0;
            for(int at=0;at<tail;at++){
                int v=todo[at],x=v%w,y=v/w;
                x0=Math.Min(x,x0);x1=Math.Max(x,x1);y0=Math.Min(y,y0);y1=Math.Max(y,y1);
                for(int yy=Math.Max(y-1,0);yy<=Math.Min(h-1,y+1);yy++)
                    for(int xx=Math.Max(x-1,0);xx<=Math.Min(w-1,x+1);xx++){
                        int k=yy*w+xx;
                        if(scores[k]<threshold)continue;
                        confidence+=scores[k];todo[tail++]=k;scores[k]=0;
                    }
            }
            if(tail<8||confidence/tail<.5||x1-x0<2||y1-y0<2)continue;
            double a=x1-x0+1,b=y1-y0+1,margin=.8*a*b/(a+b);
            var box=Rectangle.FromLTRB((int)Math.Floor((x0-margin)*src.Width/w),(int)Math.Floor((y0-margin)*src.Height/h),
                (int)Math.Ceiling((x1+1+margin)*src.Width/w),(int)Math.Ceiling((y1+1+margin)*src.Height/h));
            box.Intersect(bounds);
            if(box.Width>=3&&box.Height>=3)regions.Add(box);
            if(regions.Count>300)throw new InvalidDataException("文字过多，请分段截图。");
        }
        return regions;
    }
    static int TargetWidth(Rectangle r){return Math.Min(1440,Math.Max(10,(int)Math.Ceiling(48.0*r.Width/r.Height)));}
    public static object Read(byte[] bytes){
        using(var stream=new MemoryStream(bytes))
        using(var src=new Bitmap(stream)){
            if((long)src.Width*src.Height>60000000)throw new InvalidDataException("图片过大，请截取日程区域。");
            List<Rectangle> regions;
            using(var det=new Network("det"))regions=Locate(src,det);
            if(regions.Count==0)return null;
            var lines=new List<object>();
            using(var rec=new Network("rec")){
                int classes=rec.alphabet.Length+1;
                var boxes=regions.OrderBy(TargetWidth).ToArray();
                for(int k=0;k<boxes.Length;k+=6){
                    var batch=boxes.Skip(k).Take(6).ToArray();
                    int pitch=Math.Max(64,((TargetWidth(batch.Last())+7)/8)*8);
                    int stride=3*pitch*48;
                    var samples=new float[stride*batch.Length];
                    for(int i=0;i<batch.Length;i++)
                        Sample(src,batch[i],TargetWidth(batch[i]),48,pitch,samples,i*stride,false);
                    var scores=rec.Run(samples,pitch,48,batch.Length);
                    int steps=scores.Length/classes/batch.Length;
                    for(int i=0;i<batch.Length;i++){
                        var text=new StringBuilder();
                        int last=0,count=0;
                        double confidence=0;
                        for(int t=0;t<steps;t++){
                            int offset=(i*steps+t)*classes,best=0;
                            for(int j=1;j<classes;j++)if(scores[offset+j]>scores[offset+best])best=j;
                            if(best!=0&&last!=best){
                                text.Append(rec.alphabet[best-1]);
                                confidence+=scores[offset+best];count++;
                            }
                            last=best;
                        }
                        var box=batch[i];
                        if(count==0||confidence/count<.42||text.ToString().Trim()=="")continue;
                        lines.Add(new{text=text.ToString().Trim(),x=box.Left,y=box.Top,right=box.Right,bottom=box.Bottom,score=Math.Round(confidence/count,2)});
                    }
                }
            }
            return lines.Count==0?null:new{width=src.Width,height=src.Height,lines=lines};
        }
    }
}
#endif
