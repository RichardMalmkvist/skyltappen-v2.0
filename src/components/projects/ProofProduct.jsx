import BadgePreview from '../products/BadgePreview';
import FittedProductPreview from '../products/FittedProductPreview';
import AreaPreview from '../products/AreaPreview';
import {hasPhotographicDoorPreview} from '../../data/doorPhotoPreview';
import {isAreaPriced} from '../../data/areaPricing';
import {getFormPreviewConfig} from '../../data/previewHelpers';
import RoadAssemblyProof,{hasRoadAssembly} from './RoadAssemblyProof';

const supported=['parking_pole','parking_sign','badge','door_sign','hanging_sign','profession','destination_cube','dibond_sign','ot_board','elevator_board'];

export default function ProofProduct({group,align="center",showPrices=false}){
 const {product,form}=group;
 if(group.archivedImage)return <img className="proof-frozen-artwork" src={group.archivedImage} alt={product?.name||'Skylt'}/>;
 if(!product)return <p className="proof-missing">Artikel {group.articleNumber} saknas i artikelregistret. Kontrollera underlaget.</p>;
 if(hasRoadAssembly(group))return <FittedProductPreview><RoadAssemblyProof group={group} showPrices={showPrices}/></FittedProductPreview>;
 const preview=getFormPreviewConfig(product);
 return <FittedProductPreview align={align} horizontalAlign="right">{isAreaPriced(product)?<AreaPreview product={product} form={form} maxWidth={430}/>:(supported.includes(preview.previewType)||form?.dibondSign?.uploadedArtwork||hasPhotographicDoorPreview(product))?<BadgePreview photographic product={product} badgeId={preview.badgeId} productType={preview.productType} productForm={form} maxWidth={430}/>:product.image?<img src={product.image} alt={product.name}/>:<p className="proof-missing">Produktbild saknas</p>}</FittedProductPreview>;
}
