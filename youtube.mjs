export function youtubeVideoId(value){
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.username||url.password||url.port)return null;
    const host=url.hostname.toLowerCase().replace(/^www\./,'');
    const [,type,slug]=url.pathname.split('/');
    let id;
    if(host==='youtu.be')id=type;
    if(['youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com'].includes(host)){
      if(type==='watch')id=url.searchParams.get('v');
      if(['shorts','live','embed'].includes(type))id=slug;
    }
    return /^[\w-]{11}$/.test(id??'')?id:null;
  }catch{return null;}
}
export function isYouTubeLink(value){
  try{
    const host=new URL(value).hostname.toLowerCase().replace(/^www\./,'');
    return ['youtu.be','youtube.com','m.youtube.com','music.youtube.com','youtube-nocookie.com'].includes(host);
  }catch{return false;}
}
