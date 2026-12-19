using System;
using System.Linq;
using System.Threading.Tasks;
#if COMPOSITION
using Windows.Media.Ocr;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;
#endif

// Decode a selected image in memory only. No file path, clipboard polling or remote service.
internal static class ScreenReader {
    public static async Task<object> Recognize(byte[] bytes) {
#if COMPOSITION
        if (bytes.Length==0 || bytes.Length>12*1024*1024) throw new ArgumentException("请选择 12 MB 以内的图片。");
        try {
            var local=await Task.Run(()=>LocalOcr.Read(bytes));
            if(local!=null)return local;
        } catch(Exception e){System.Diagnostics.Debug.WriteLine(e.Message);}
        var engine=OcrEngine.TryCreateFromLanguage(new Windows.Globalization.Language("zh-Hans"))
                  ?? OcrEngine.TryCreateFromUserProfileLanguages();
        if(engine==null)throw new InvalidOperationException("系统未安装文字识别语言包，可在 Windows 语言设置中添加中文 OCR。");
        using (var stream=new InMemoryRandomAccessStream()){
            using (var writer=new DataWriter(stream)){
                writer.WriteBytes(bytes);
                await writer.StoreAsync();
                writer.DetachStream();
            }
            stream.Seek(0);
            var decoder=await BitmapDecoder.CreateAsync(stream);
            double width=decoder.PixelWidth, height=decoder.PixelHeight;
            if (width*height>60000000)throw new InvalidOperationException("图片过大，请截取日程区域再导入。");
            double factor=Math.Min(3,Math.Min(2900,OcrEngine.MaxImageDimension)/Math.Max(width,height));
            var transform=new BitmapTransform {
                ScaledWidth=(uint)Math.Max(1,Math.Round(width*factor)),
                ScaledHeight=(uint)Math.Max(1,Math.Round(height*factor)),
                InterpolationMode=BitmapInterpolationMode.Cubic
            };
            using (var image=await decoder.GetSoftwareBitmapAsync(BitmapPixelFormat.Bgra8,BitmapAlphaMode.Premultiplied,transform,
                ExifOrientationMode.RespectExifOrientation,ColorManagementMode.DoNotColorManage)) {
                var result=await engine.RecognizeAsync(image);
                var lines=result.Lines.Where(l=>l.Words.Count>0).Take(800).Select(l=>new {
                    text=l.Text,
                    x=(int)l.Words.Min(w=>w.BoundingRect.Left),
                    y=(int)l.Words.Min(w=>w.BoundingRect.Top),
                    right=(int)l.Words.Max(w=>w.BoundingRect.Right),
                    bottom=(int)l.Words.Max(w=>w.BoundingRect.Bottom)
                }).ToArray();
                return new {width=image.PixelWidth,height=image.PixelHeight,lines=lines};
            }
        }
#else
        await Task.Yield();
        throw new InvalidOperationException("此构建没有 Windows OCR 组件。");
#endif
    }
}
