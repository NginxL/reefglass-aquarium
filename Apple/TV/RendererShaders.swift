// A native Metal pass over the same photographs, reef mask, coral flow field
// and articulated fish meshes used by the desktop aquarium.
let reefMetalSource = """
#include <metal_stdlib>
using namespace metal;
constexpr sampler linearEdge(coord::normalized, address::clamp_to_edge, filter::linear);
struct Frame { float4 camera; float4 flow; }; // crop origin/extent, current X/Y, time, display width
struct Surface { float4 clip [[position]]; float2 uv; float2 reef; };
constant float aspect = 1672.0 / 941.0;
float2 project(float2 world, constant Frame& f) {
    return ((world-f.camera.xy)/f.camera.zw*2.0-1.0)*float2(1,-1);
}
float2 quadUV(uint id) { return float2(id&1, (id>>1)&1); }
vertex Surface background(uint id [[vertex_id]], constant Frame& f [[buffer(1)]]) {
    float2 uv=quadUV(id), p=f.camera.xy+uv*f.camera.zw;
    return {float4(uv*float2(2,-2)+float2(-1,1),.999,1),uv,p};
}
fragment float4 reefLight(Surface s [[stage_in]],constant Frame& f [[buffer(1)]],
      texture2d<float> reef [[texture(0)]],texture2d<float> flex [[texture(1)]]) {
    float2 p=s.reef,q=p;float t=f.flow.z;
    float2 local=(p*float2(1672,941)-float2(464,334))/float2(486,352);
    if(all(local>=0.0)&&all(local<=1.0)){
        float4 bend=(flex.sample(linearEdge,local)*255.0-128.0)/112.0;
        q+=(f.flow.x*bend.rg+f.flow.y*bend.ba)/float2(1672,941);
    }
    q+=(1.0-smoothstep(0.0,.135,p.y))*.0018*float2(sin(p.y*71.0+t*1.55),cos(p.x*56.0+t*.88));
    float3 c=reef.sample(linearEdge,q).rgb;
    float lum=dot(c,float3(.25,.59,.16));
    float sand=smoothstep(.72,.95,p.y)*smoothstep(.24,.63,lum);
    float net=sin(p.x*50.0+p.y*28.0+t*.47+2.0*sin(p.y*31.0-t*.36))+sin(p.x*35.0-p.y*59.0-t*.41);
    float glint=pow(max(0.0,1.0-abs(net)*.84),8.0);
    c*=1.0+sand*(glint*.24-.035);
    float exposure=smoothstep(.20,.65,p.y)*smoothstep(.16,.56,lum);
    float swell=sin(22.0*p.x+7.0*p.y+.8*sin(9.0*p.y)-t*.43),cross=sin(13.0*p.x-11.0*p.y+t*.31);
    c*=1.0+exposure*(.042*swell+.019*cross);
    float ray=p.x+.32*p.y+.015*sin(t*.17+p.y*5.0);
    float rays=pow(.5+.5*sin(ray*27.0-t*.19+1.15*sin(ray*8.0+t*.14)),7.0);
    float fine=pow(.5+.5*sin(ray*88.0-t*.25),5.0);
    float water=(1.0-smoothstep(.13,.55,lum))*(1.0-smoothstep(.12,.76,p.y));
    c+=float3(.026,.095,.102)*water*(rays+.16*fine)*(.71+.23*sin(t*.27));
    c*=.985+.020*sin(p.x*16.0+p.y*15.0+t*.56)*smoothstep(.2,.7,lum);
    return float4(c,1);
}
struct FishVertex { float4 uv, joint, motion, normal, face; };
struct Pose { float4 site, heading, roll, fin, shape, age, pigment, spare; float4 spine[33]; float ripple[36]; };
struct FishPixel { float4 clip [[position]]; float4 uv; float2 lightHead; float2 world; };
vertex FishPixel swimmer(uint id [[vertex_id]],device const FishVertex* mesh [[buffer(0)]],
                         constant Frame& f [[buffer(1)]],constant Pose& p [[buffer(2)]]) {
    FishVertex v=mesh[id];int j=int(v.joint.x);float4 bone=mix(p.spine[j],p.spine[j+1],v.joint.y);
    float fan=v.motion.x,spread=fan<0?p.fin.x:p.fin.y,sweep=fan<0?p.fin.z:p.fin.w;
    int k=min(31,int(v.motion.y));
    float coil=p.shape.w*mix(p.ripple[k],p.ripple[k+1],v.motion.y-float(k));
    float flex=p.age.w*v.motion.z*p.ripple[j];
    float z=v.joint.w+fan*spread*.046+flex+coil+p.shape.x*pow(1.0-v.uv.y,2.0);
    float x=bone.x-z*bone.w+.042*abs(fan)*sweep-v.motion.w*.048*v.face.x*p.shape.y;
    float lateral=bone.y+z*bone.z,y=v.joint.z+.26*coil+abs(fan)*(.015*spread-.010*sweep);
    float cy=p.heading.x,sy=p.heading.y,cp=p.heading.z,sp=p.heading.w,cb=p.roll.x,sb=p.roll.y;
    float ry=y*cb-lateral*sb,rz=y*sb+lateral*cb;
    float forward=x*cp-ry*sp,height=x*sp+ry*cp,depth=forward*sy+rz*cy;
    float2 world=p.site.xy+float2(forward*cy-rz*sy,height*aspect)*p.roll.z*p.site.z/(1.0-depth*.10);
    float fl=.28*cy+.17*sy,sl=-.28*sy+.17*cy,up=-fl*sp-.94*cp;
    float3 light=float3(fl*cp-.94*sp,up*cb+sl*sb,-up*sb+sl*cb);
    float fill=mix(1.0,.92+.08*abs(v.normal.x*sy+v.normal.z*cy),p.shape.z);
    float shade=v.normal.w*p.roll.w*(.965+.048*depth)*fill*(.98+.14*dot(v.normal.xyz,light));
    float front=p.shape.y;
    return {float4(project(world,f),.1+.7*p.site.w-.002*depth,1),v.uv,float2(shade,v.face.x*front*front*(3.0-2.0*front)),world};
}
float3 gold(float3 c,float2 uv,bool front) {
    float eye=front?length(float2((abs(uv.x-.50)-.30)/.064,(uv.y-.49)/.092)):
                    length((uv-float2(.847,.35))/float2(.032,.075));
    float pupil=saturate((1.18-eye)*5.0)*saturate((90.0-max(c.r,c.g)*255.0)/55.0);
    float mouth=front?saturate(1.0-length((uv-float2(.5,.86))/float2(.16,.075))):
                      saturate(1.0-length((uv-float2(.96,.66))/float2(.07,.08)));
    float relief=saturate(.45+.60*saturate(dot(c,float3(.35,.50,.15))*255.0/195.0)+.11*sin(M_PI_F*uv.y)-.12*uv.y);
    return mix(saturate(float3(104.0+157.0*relief,48.0+197.0*relief,3.0+40.0*relief*relief)/255.0),c,
               max(pupil,mouth*saturate((72.0-c.r*255.0)/62.0)));
}
float3 young(float3 c,float2 uv,int kind,texture2d<float> skin) {
    if(kind==1)return gold(c,uv,false);
    if(kind==2){
        float d=length((uv-float2(.472,.43))*float2(1,1.07*skin.get_height()/skin.get_width()));
        float rim=saturate((d-.062)/.004);
        return mix(c,(float3(11,16,28)+rim*float3(20,162,216))*(.55+.45*c.g)/255.0,saturate((.081-d)/.005));
    }
    if(kind==3){
        float2 xy=(uv-float2(.49,.49))/float2(.32,.34);
        float phase=(uv.y+.48*(uv.x-.58)*(uv.x-.58)+.011*sin(9.0*uv.x+2.0*uv.y))*M_PI_F*24.0;
        return c*(1.0-float3(.25,.43,.58)*saturate((cos(phase)-.28)*1.8)*saturate((1.0-dot(xy,xy))*5.0)*saturate((c.b-c.r)*255.0/28.0));
    }
    float2 xy=(uv-float2(.65,.50))/float2(.20,.18);
    float3 a=skin.sample(linearEdge,uv-float2(.008,0)).rgb,b=skin.sample(linearEdge,uv+float2(.008,0)).rgb;
    float3 d=skin.sample(linearEdge,uv-float2(0,.01)).rgb,e=skin.sample(linearEdge,uv+float2(0,.01)).rgb;
    float3 near=min(min(max(a,b),max(d,e)),max(min(a,b),min(d,e)));
    return c-saturate((1.0-dot(xy,xy))*6.0)*.88*max(float3(0),c-near-6.0/255.0);
}
fragment float4 fishColor(FishPixel s [[stage_in]],constant Pose& p [[buffer(2)]],texture2d<float> skin [[texture(0)]],
                          texture2d<float> heads [[texture(1)]],texture2d<float> cover [[texture(2)]]) {
    if(s.world.y>p.age.z)discard_fragment();
    float4 c=skin.sample(linearEdge,s.uv.xy);float a=c.a;
    c.rgb/=max(.001,a);
    if(p.age.x>0&&p.pigment.x>.5)c.rgb=mix(c.rgb,young(c.rgb,s.uv.xy,int(p.pigment.y),skin),p.age.x);
    float4 tint=s.uv.y<.5?mix(float4(133,220,231,.12),float4(10,52,76,.07),s.uv.y*2.0):
                            mix(float4(10,52,76,.07),float4(5,33,57,.27),(s.uv.y-.5)*2.0);
    c.rgb=mix(c.rgb,tint.rgb/255.0,tint.a);
    if(s.lightHead.y>0){
        float4 head=heads.sample(linearEdge,s.uv.zw);head.rgb/=max(.001,head.a);
        if(p.age.x>0&&p.pigment.y==1)head.rgb=mix(head.rgb,gold(head.rgb,(s.uv.zw*float2(1536,2560)-float2(768,1024))/256.0,true),p.age.x);
        float blend=s.lightHead.y*head.a;
        c.rgb=mix(c.rgb,head.rgb*float3(.96,.98,1),blend);a=mix(a,mix(1.0,a,p.shape.z),blend);
    }
    if(a<.10)discard_fragment();
    if(p.site.w>p.pigment.z)a*=1.0-cover.sample(linearEdge,s.world).a;
    a*=p.age.y;if(a<.009)discard_fragment();
    return float4(c.rgb*s.lightHead.x*a,a);
}
vertex Surface invert(uint id [[vertex_id]],constant Frame& f [[buffer(1)]],constant float4* u [[buffer(2)]]) {
    float2 uv=quadUV(id),d=float2(uv.x-.5,(uv.y-1.0)*u[1].w)*u[0].z;
    if(u[1].z==1)d.x+=.045*sin(u[1].x)*d.y;
    if(u[1].z==1||u[1].z==2)d.y*=1.0+.012*cos(u[1].x);
    float a=u[0].w;float2 p=u[0].xy+float2(d.x*cos(a)-d.y*sin(a),(d.x*sin(a)+d.y*cos(a))*aspect);
    return {float4(project(p,f),.98,1),uv,p};
}
fragment float4 invertColor(Surface s [[stage_in]],constant float4* u [[buffer(2)]],texture2d<float> skin [[texture(0)]]) {
    float2 uv=s.uv;
    if(u[1].z==3)uv.x-=.033*(max(0.0,.46-uv.y)+max(0.0,uv.y-.65))*sin(u[1].x+uv.y*4.0);
    if(any(uv<0.0)||any(uv>1.0))discard_fragment();
    return skin.sample(linearEdge,uv)*u[1].y;
}
vertex Surface shadow(uint id [[vertex_id]],constant Frame& f [[buffer(1)]],constant float4* u [[buffer(2)]]) {
    float2 uv=quadUV(id),d=(uv-.5)*u[0].zw*1.5;
    float a=u[1].x;float2 p=u[0].xy+float2(d.x*cos(a)-d.y*sin(a),(d.x*sin(a)+d.y*cos(a))*u[1].y*aspect);
    return {float4(project(p,f),.99,1),(uv-.5)*1.5+.5,p};
}
fragment float4 shade(Surface s [[stage_in]],constant float4* u [[buffer(2)]],texture2d<float> skin [[texture(0)]],texture2d<float> cover [[texture(2)]]) {
    float a=0;float radius=mix(.038,.13,u[1].z);
    for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){
        float2 uv=s.uv+float2(i,j)*radius;
        if(all(uv>=0.0)&&all(uv<=1.0))a+=skin.sample(linearEdge,uv).a/9.0;
    }
    float rock=cover.sample(linearEdge,s.reef).a;
    float sand=smoothstep(.42,.53,s.reef.x)*.10+.72-.04*smoothstep(.72,1.0,s.reef.x);
    a*=u[1].w*(u[2].x>.5?rock:(1.0-rock)*smoothstep(sand-.003,sand+.003,s.reef.y));
    return float4(float3(.027,.09,.13)*a,a);
}
struct Mote {float4 clip [[position]]; float size [[point_size]]; float alpha;};
vertex Mote mote(uint i [[vertex_id]],constant Frame& f [[buffer(1)]]) {
    float x=fract(.04+i*.618033),y=fract(.11+i*.37619),z=fract(i*.4127),t=f.flow.z;
    float2 p=float2(fract(x+t*(.0016+.0053*z)),y+.008*sin(t*.28+x*21.0)+.004*cos(t*.18+z));
    return {float4(p*float2(2,-2)+float2(-1,1),.1+.7*(1.0-z),1),max(1.0,(.65+1.88*z)*f.flow.w/1672.0),.10+.20*z};
}
fragment float4 particle(Mote p [[stage_in]],float2 coord [[point_coord]]) {
    float a=p.alpha*(1.0-smoothstep(.28,.50,length(coord-.5)));
    return float4(float3(.75,.90,.87)*a,a);
}
"""
