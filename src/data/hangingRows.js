function hangingRowsMm(width,height,double){
 const large=width>=1500,symbolSize=large?117:70;
 if(!double)return {centers:[height/2],symbolSize};
 // The existing upper arrow axis defines the first row. Keep 5 mm between
 // full-size symbols where the face height allows it.
 const first=Math.min(height,large?140:93)/2+8;
 const second=Math.min(first+symbolSize+5,height-symbolSize/2);
 return {centers:[first,Math.max(first,second)],symbolSize};
}

module.exports={hangingRowsMm};
