using System;
using System.Diagnostics;
using System.IO;
using System.IO.Pipes;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading.Tasks;

// One local request at a time. The WebView remains the sole owner of the task state.
internal sealed class AgendaChannel : IDisposable {
    readonly Func<string,Task<string>> dispatch;
    readonly string name;
    readonly PipeSecurity acl;
    volatile bool stopped;
    NamedPipeServerStream current;

    public AgendaChannel(string testName,Func<string,Task<string>> handler) {
        dispatch=handler;
        var sid=WindowsIdentity.GetCurrent().User;
        name="AgendaBoard.v1."+Process.GetCurrentProcess().SessionId+"."+sid.Value+testName;
        acl=new PipeSecurity();
        acl.SetAccessRuleProtection(true,false);
        acl.AddAccessRule(new PipeAccessRule(new SecurityIdentifier(WellKnownSidType.NetworkSid,null),
            PipeAccessRights.FullControl,AccessControlType.Deny));
        acl.AddAccessRule(new PipeAccessRule(sid,PipeAccessRights.FullControl,AccessControlType.Allow));
        current=Create();
        Task.Run((Func<Task>)Listen);
    }
    NamedPipeServerStream Create() {
        return new NamedPipeServerStream(name,PipeDirection.InOut,1,PipeTransmissionMode.Byte,
            PipeOptions.Asynchronous,8192,8192,acl);
    }
    static async Task ReadExact(Stream s,byte[] buffer) {
        int pos=0;
        while(pos<buffer.Length) {
            int n=await s.ReadAsync(buffer,pos,buffer.Length-pos);
            if(n==0)throw new EndOfStreamException();
            pos+=n;
        }
    }
    async Task Exchange(NamedPipeServerStream pipe) {
        var header=new byte[4];
        await ReadExact(pipe,header);
        int size=BitConverter.ToInt32(header,0);
        if(size<2||size>65536)throw new InvalidDataException();
        var data=new byte[size];
        await ReadExact(pipe,data);
        var result=await dispatch(new UTF8Encoding(false,true).GetString(data));
        var bytes=Encoding.UTF8.GetBytes(result+"\n");
        await pipe.WriteAsync(bytes,0,bytes.Length);
        // The client closes after reading its complete reply.
        await pipe.ReadAsync(header,0,1);
    }
    async Task Listen() {
        while(!stopped) {
            bool failed=false;
            try {
                using(var pipe=current??(current=Create())) {
                    await pipe.WaitForConnectionAsync();
                    Task exchange=Exchange(pipe);
                    if(await Task.WhenAny(exchange,Task.Delay(15000))==exchange)await exchange;
                    else {
                        pipe.Dispose();
                        try{await exchange;}catch(IOException){}catch(ObjectDisposedException){}
                    }
                }
            } catch(Exception) {
                failed=true;
            } finally {current=null;}
            if(failed&&!stopped)await Task.Delay(75);
        }
    }
    public void Dispose() {
        stopped=true;
        var pipe=current;
        if(pipe!=null)pipe.Dispose();
    }
}
